const express = require("express");
const router = express.Router();
const { getPrisma } = require("../db");
const { setFlash } = require("../middlewares/flash");

function cartToArray(cartObj) {
  return Object.values(cartObj || {});
}

function cartTotals(cartArr) {
  const total = cartArr.reduce((sum, it) => sum + (Number(it.lineTotal) || 0), 0);
  const itemsCount = cartArr.reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
  return { total, itemsCount };
}

// Precio de venta compatible (nuevo salePrice y fallback a price)
function getSalePrice(product) {
  const v = product?.salePrice ?? product?.price ?? 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// Costo compatible
function getCostPrice(product) {
  const v = product?.costPrice ?? 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

router.get("/", async (req, res) => {
  const prisma = getPrisma();
  const q = (req.query.q || "").trim();

  const products = await prisma.product.findMany({
    where: {
      active: true,
      ...(q
        ? { OR: [{ name: { contains: q } }, { sku: { contains: q } }] }
        : {})
    },
    orderBy: { name: "asc" },
    take: 60
  });

  // Si el carrito tiene items antiguos con unitPrice undefined (por el cambio de schema),
  // los "repararemos" al renderizar el index: recalculamos unitPrice/lineTotal desde DB si hace falta.
  const cart = req.session.cart || {};
  const cartArr = cartToArray(cart);

  // Reparación suave (sin romper): si unitPrice es null/NaN => tomar de DB
  for (const it of cartArr) {
    if (!Number.isFinite(Number(it.unitPrice)) || Number(it.unitPrice) <= 0) {
      const p = await prisma.product.findUnique({ where: { id: it.productId } });
      if (p) {
        const fixedUnitPrice = getSalePrice(p);
        it.unitPrice = fixedUnitPrice;
        it.lineTotal = (Number(it.qty) || 0) * fixedUnitPrice;
        cart[String(it.productId)] = it;
      }
    }
  }
  req.session.cart = cart;

  const { total, itemsCount } = cartTotals(cartToArray(req.session.cart));

  res.render("pos/index", { products, q, cartArr: cartToArray(req.session.cart), total, itemsCount });
});

router.post("/cart/add", async (req, res) => {
  const prisma = getPrisma();
  const productId = Number(req.body.productId);

  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product || !product.active) {
    setFlash(req, "danger", "Producto no disponible.");
    return res.redirect("/");
  }

  const unitPrice = getSalePrice(product);

  const cart = req.session.cart || {};
  const key = String(product.id);

  const current = cart[key] || {
    productId: product.id,
    name: product.name,
    sku: product.sku,
    unitPrice, // ✅ ahora salePrice
    qty: 0,
    lineTotal: 0
  };

  if (current.qty + 1 > product.stock) {
    setFlash(req, "warning", `Stock insuficiente. Stock actual: ${product.stock}`);
    return res.redirect(`/?q=${encodeURIComponent(req.query.q || "")}`);
  }

  // Si el producto cambió de precio, nos aseguramos de dejar el precio actual
  current.unitPrice = unitPrice;

  current.qty += 1;
  current.lineTotal = current.qty * current.unitPrice;

  cart[key] = current;
  req.session.cart = cart;

  return res.redirect(`/?q=${encodeURIComponent(req.query.q || "")}`);
});

router.post("/cart/set", async (req, res) => {
  const prisma = getPrisma();
  const productId = Number(req.body.productId);
  const qty = Math.max(0, Number(req.body.qty || 0));

  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product) return res.redirect("/");

  const cart = req.session.cart || {};
  const key = String(productId);

  if (qty === 0) {
    delete cart[key];
    req.session.cart = cart;
    return res.redirect("/");
  }

  if (qty > product.stock) {
    setFlash(req, "warning", `Stock insuficiente. Stock actual: ${product.stock}`);
    return res.redirect("/");
  }

  const unitPrice = getSalePrice(product);

  cart[key] = {
    productId: product.id,
    name: product.name,
    sku: product.sku,
    unitPrice,            // ✅ ahora salePrice
    qty,
    lineTotal: qty * unitPrice
  };

  req.session.cart = cart;
  return res.redirect("/");
});

router.post("/cart/clear", (req, res) => {
  req.session.cart = {};
  return res.redirect("/");
});

router.post("/checkout", async (req, res) => {
  const prisma = getPrisma();

  const paymentMethod = req.body.paymentMethod; // cash | card
  const cashReceived = Number(req.body.cashReceived || 0);

  const cartArr = cartToArray(req.session.cart);
  if (cartArr.length === 0) {
    setFlash(req, "warning", "El carrito está vacío.");
_toggle
    return res.redirect("/");
  }

  // Validaciones y recalcular totales desde DB (para evitar precios viejos/undefined)
  const normalizedCart = [];

  for (const it of cartArr) {
    const p = await prisma.product.findUnique({ where: { id: it.productId } });
    if (!p || !p.active) {
      setFlash(req, "danger", "Hay un producto no disponible en el carrito.");
      return res.redirect("/");
    }
    if (it.qty > p.stock) {
      setFlash(req, "warning", `Stock insuficiente para ${p.name}. Stock: ${p.stock}`);
      return res.redirect("/");
    }

    const unitPrice = getSalePrice(p);
    const unitCost = getCostPrice(p);
    const qty = Number(it.qty) || 0;
    const lineTotal = qty * unitPrice;

    normalizedCart.push({
      productId: p.id,
      name: p.name,
      sku: p.sku,
      qty,
      unitPrice,
      unitCost,
      lineTotal
    });
  }

  const total = normalizedCart.reduce((s, it) => s + it.lineTotal, 0);

  let changeGiven = null;
  let cashReceivedDb = null;

  if (paymentMethod === "cash") {
    cashReceivedDb = cashReceived;
    if (cashReceivedDb < total) {
      setFlash(req, "warning", "Monto recibido es menor al total.");
      return res.redirect("/");
    }
    changeGiven = cashReceivedDb - total;
  }

  const sale = await prisma.$transaction(async (tx) => {
    const createdSale = await tx.sale.create({
      data: {
        total,
        paymentMethod,
        cashReceived: cashReceivedDb,
        changeGiven
      }
    });

    for (const it of normalizedCart) {
      await tx.saleItem.create({
        data: {
          saleId: createdSale.id,
          productId: it.productId,
          qty: it.qty,
          unitPrice: it.unitPrice,
          unitCost: it.unitCost,     // ✅ NUEVO para Finanzas
          lineTotal: it.lineTotal
        }
      });

      await tx.product.update({
        where: { id: it.productId },
        data: { stock: { decrement: it.qty } }
      });
    }

    return createdSale;
  });

  req.session.cart = {};
  return res.redirect(`/receipt/${sale.id}`);
});

router.get("/receipt/:id", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);

  const sale = await prisma.sale.findUnique({
    where: { id },
    include: { items: { include: { product: true } } }
  });

  if (!sale) return res.status(404).send("Venta no encontrada");
  res.render("pos/receipt", { sale });
});

module.exports = router;
