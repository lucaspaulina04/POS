const express = require("express");
const router = express.Router();
const { getPrisma } = require("../db");
const { setFlash } = require("../middlewares/flash");

// Helpers
const asString = (v) => String(v ?? "").trim();
const asNumber = (v, def = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
};

// ------------------------------------------------------
// ADMIN - PRODUCTOS (LISTA AGRUPADA)
// GET /admin/products
// ------------------------------------------------------
router.get("/products", async (req, res) => {
  const prisma = getPrisma();

  const categories = await prisma.category.findMany({
    orderBy: { name: "asc" },
    include: { products: { orderBy: { name: "asc" } } }
  });

  const uncategorized = await prisma.product.findMany({
    where: { categoryId: null },
    orderBy: { name: "asc" },
    include: { category: true }
  });

  res.render("admin/products", { categories, uncategorized });
});

// ------------------------------------------------------
// ADMIN - DETALLE DE CATEGORÍA
// GET /admin/categories/:id
// ------------------------------------------------------
router.get("/categories/:id", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);

  if (!id) return res.redirect("/admin/products");

  const category = await prisma.category.findUnique({
    where: { id },
    include: {
      products: {
        orderBy: { name: "asc" },
        include: { category: true }
      }
    }
  });

  if (!category) {
    setFlash(req, "warning", "Categoría no encontrada.");
    return res.redirect("/admin/products");
  }

  res.render("admin/category_products", { category });
});

// ------------------------------------------------------
// CREAR CATEGORÍA
// POST /admin/categories
// ------------------------------------------------------
router.post("/categories", async (req, res) => {
  const prisma = getPrisma();
  const name = asString(req.body.name);

  if (!name || name.length < 2 || name.length > 40) {
    setFlash(req, "warning", "Nombre de categoría inválido.");
    return res.redirect("/admin/products");
  }

  try {
    await prisma.category.create({ data: { name } });
    setFlash(req, "success", "Categoría creada.");
  } catch (e) {
    setFlash(req, "warning", "La categoría ya existe.");
  }

  return res.redirect("back");
});

// ------------------------------------------------------
// CREAR CATEGORÍA DESDE FORM PRODUCTO
// POST /admin/categories/from-product
// ------------------------------------------------------
router.post("/categories/from-product", async (req, res) => {
  const prisma = getPrisma();
  const name = asString(req.body.newCategoryName);

  if (!name || name.length < 2 || name.length > 40) {
    setFlash(req, "warning", "Nombre de categoría inválido.");
    return res.redirect("back");
  }

  try {
    await prisma.category.create({ data: { name } });
    setFlash(req, "success", "Categoría creada. Ahora selecciónala en el combo.");
  } catch (e) {
    setFlash(req, "warning", "La categoría ya existe. Selecciónala en el combo.");
  }

  return res.redirect("back");
});

// ------------------------------------------------------
// RENOMBRAR CATEGORÍA
// POST /admin/categories/:id/rename
// ------------------------------------------------------
router.post("/categories/:id/rename", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);
  const name = asString(req.body.name);

  if (!id || !name || name.length < 2 || name.length > 40) {
    setFlash(req, "warning", "Nombre de categoría inválido.");
    return res.redirect("back");
  }

  try {
    await prisma.category.update({ where: { id }, data: { name } });
    setFlash(req, "success", "Categoría actualizada.");
  } catch (e) {
    setFlash(req, "warning", "No se pudo renombrar (¿ya existe ese nombre?).");
  }

  return res.redirect("back");
});

// ------------------------------------------------------
// ELIMINAR CATEGORÍA (solo si está vacía)
// POST /admin/categories/:id/delete
// ------------------------------------------------------
router.post("/categories/:id/delete", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);

  if (!id) return res.redirect("back");

  const cat = await prisma.category.findUnique({
    where: { id },
    include: { products: true }
  });

  if (!cat) {
    setFlash(req, "warning", "Categoría no encontrada.");
    return res.redirect("back");
  }

  if ((cat.products || []).length > 0) {
    setFlash(req, "warning", "No se puede eliminar: la categoría tiene productos.");
    return res.redirect("back");
  }

  await prisma.category.delete({ where: { id } });
  setFlash(req, "success", "Categoría eliminada.");
  return res.redirect("back");
});

// ------------------------------------------------------
// NUEVO / EDITAR PRODUCTO
// ------------------------------------------------------
router.get("/products/new", async (req, res) => {
  const prisma = getPrisma();
  const categories = await prisma.category.findMany({ orderBy: { name: "asc" } });
  const suppliers = await prisma.supplier.findMany({ orderBy: { name: "asc" } });

  res.render("admin/product_form", {
    mode: "new",
    product: null,
    categories,
    suppliers
  });
});

router.get("/products/:id/edit", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);

  const product = await prisma.product.findUnique({ where: { id } });
  const categories = await prisma.category.findMany({ orderBy: { name: "asc" } });
  const suppliers = await prisma.supplier.findMany({ orderBy: { name: "asc" } });

  if (!product) return res.status(404).send("Producto no encontrado");

  res.render("admin/product_form", {
    mode: "edit",
    product,
    categories,
    suppliers
  });
});

// ------------------------------------------------------
// CREAR PRODUCTO
// POST /admin/products
// ------------------------------------------------------
router.post("/products", async (req, res) => {
  const prisma = getPrisma();

  try {
    const name = asString(req.body.name);
    const sku = asString(req.body.sku);

    const salePrice = asNumber(req.body.salePrice, 0);
    const costPrice = asNumber(req.body.costPrice, 0);
    const stock = asNumber(req.body.stock, 0);
    const active = req.body.active === "on";

    const categoryId = req.body.categoryId ? Number(req.body.categoryId) : null;
    const supplierId = req.body.supplierId ? Number(req.body.supplierId) : null;

    if (!name || !sku || salePrice < 0 || costPrice < 0 || stock < 0) {
      setFlash(req, "warning", "Datos inválidos.");
      return res.redirect("/admin/products/new");
    }

    await prisma.product.create({
      data: {
        name,
        sku,
        salePrice,
        costPrice,
        stock,
        active,
        categoryId,
        supplierId
      }
    });

    setFlash(req, "success", "Producto creado.");
    return res.redirect("/admin/products");
  } catch (e) {
    console.error(e);

    if (e?.code === "P2002") {
      setFlash(req, "warning", "No se pudo crear: SKU ya existe.");
      return res.redirect("/admin/products/new");
    }

    setFlash(req, "danger", "No se pudo crear el producto.");
    return res.redirect("/admin/products/new");
  }
});

// ------------------------------------------------------
// ACTUALIZAR PRODUCTO
// POST /admin/products/:id
// ------------------------------------------------------
router.post("/products/:id", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);

  try {
    const name = asString(req.body.name);
    const sku = asString(req.body.sku);

    const salePrice = asNumber(req.body.salePrice, 0);
    const costPrice = asNumber(req.body.costPrice, 0);
    const stock = asNumber(req.body.stock, 0);
    const active = req.body.active === "on";

    const categoryId = req.body.categoryId ? Number(req.body.categoryId) : null;
    const supplierId = req.body.supplierId ? Number(req.body.supplierId) : null;

    if (!id || !name || !sku || salePrice < 0 || costPrice < 0 || stock < 0) {
      setFlash(req, "warning", "Datos inválidos.");
      return res.redirect(`/admin/products/${id}/edit`);
    }

    await prisma.product.update({
      where: { id },
      data: {
        name,
        sku,
        salePrice,
        costPrice,
        stock,
        active,
        categoryId,
        supplierId
      }
    });

    setFlash(req, "success", "Producto actualizado.");
    return res.redirect("/admin/products");
  } catch (e) {
    console.error(e);

    if (e?.code === "P2002") {
      setFlash(req, "warning", "No se pudo actualizar: SKU ya existe.");
      return res.redirect(`/admin/products/${id}/edit`);
    }

    setFlash(req, "danger", "No se pudo actualizar el producto.");
    return res.redirect(`/admin/products/${id}/edit`);
  }
});

// ------------------------------------------------------
// ELIMINAR PRODUCTO (solo si NO tiene ventas)
// POST /admin/products/:id/delete
// ------------------------------------------------------
router.post("/products/:id/delete", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);

  if (!id) return res.redirect("back");

  try {
    const saleItemsCount = await prisma.saleItem.count({ where: { productId: id } });

    if (saleItemsCount > 0) {
      setFlash(req, "warning", "No se puede eliminar: el producto tiene ventas asociadas.");
      return res.redirect("back");
    }

    await prisma.product.delete({ where: { id } });
    setFlash(req, "success", "Producto eliminado.");
    return res.redirect("back");
  } catch (e) {
    console.error(e);
    setFlash(req, "danger", "No se pudo eliminar el producto.");
    return res.redirect("back");
  }
});

// ------------------------------------------------------
// ACTIVAR/DESACTIVAR PRODUCTO
// POST /admin/products/:id/toggle
// ------------------------------------------------------
router.post("/products/:id/toggle", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);

  const p = await prisma.product.findUnique({ where: { id } });
  if (!p) return res.redirect("/admin/products");

  await prisma.product.update({ where: { id }, data: { active: !p.active } });
  return res.redirect("back");
});

// ------------------------------------------------------
// STOCK +1 / -1
// POST /admin/products/:id/stock
// ------------------------------------------------------
router.post("/products/:id/stock", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);
  const delta = asNumber(req.body.delta, 0);

  if (!Number.isFinite(delta) || delta === 0) return res.redirect("back");

  await prisma.product.update({
    where: { id },
    data: { stock: { increment: delta } }
  });

  return res.redirect("back");
});

// ------------------------------------------------------
// CIERRE DE CAJA
// GET /admin/closeout
// ------------------------------------------------------
router.get("/closeout", async (req, res) => {
  const prisma = getPrisma();

  const dateStr = asString(req.query.date);
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, "0");
  const dd = String(today.getDate()).padStart(2, "0");
  const defaultDateStr = `${yyyy}-${mm}-${dd}`;
  const useDate = dateStr || defaultDateStr;

  const start = new Date(`${useDate}T00:00:00.000`);
  const end = new Date(`${useDate}T23:59:59.999`);

  const sales = await prisma.sale.findMany({
    where: { createdAt: { gte: start, lte: end } },
    orderBy: { createdAt: "asc" },
    select: { id: true, createdAt: true, total: true, paymentMethod: true }
  });

  const summary = {
    totalCount: sales.length,
    totalAmount: sales.reduce((a, s) => a + (s.total || 0), 0),

    cashCount: sales.filter(s => s.paymentMethod === "cash").length,
    cashAmount: sales.filter(s => s.paymentMethod === "cash").reduce((a, s) => a + (s.total || 0), 0),

    cardCount: sales.filter(s => s.paymentMethod === "card").length,
    cardAmount: sales.filter(s => s.paymentMethod === "card").reduce((a, s) => a + (s.total || 0), 0),

    // ✅ NUEVO: transfer
    transferCount: sales.filter(s => s.paymentMethod === "transfer").length,
    transferAmount: sales.filter(s => s.paymentMethod === "transfer").reduce((a, s) => a + (s.total || 0), 0)
  };

  res.render("admin/closeout", { dateStr: useDate, summary, sales });
});

// ------------------------------------------------------
// FINANZAS + BALANCE INVENTARIO
// GET /admin/finance
// ------------------------------------------------------
router.get("/finance", async (req, res) => {
  const prisma = getPrisma();
  const mode = asString(req.query.mode) || "day"; // day | month | range

  const pad2 = (n) => String(n).padStart(2, "0");
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;
  const monthStr = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}`;

  let start, end, label = "";

  if (mode === "month") {
    const m = asString(req.query.month) || monthStr; // YYYY-MM
    const [y, mth] = m.split("-").map(Number);
    start = new Date(y, mth - 1, 1, 0, 0, 0, 0);
    end = new Date(y, mth, 0, 23, 59, 59, 999);
    label = `Mes: ${m}`;
  } else if (mode === "range") {
    const s = asString(req.query.start) || todayStr;
    const e = asString(req.query.end) || todayStr;
    start = new Date(`${s}T00:00:00.000`);
    end = new Date(`${e}T23:59:59.999`);
    label = `Rango: ${s} a ${e}`;
  } else {
    const d = asString(req.query.date) || todayStr;
    start = new Date(`${d}T00:00:00.000`);
    end = new Date(`${d}T23:59:59.999`);
    label = `Día: ${d}`;
  }

  const sales = await prisma.sale.findMany({
    where: { createdAt: { gte: start, lte: end } },
    orderBy: { createdAt: "asc" },
    include: {
      items: {
        include: {
          product: { include: { category: true } }
        }
      }
    }
  });

  const totals = {
    salesCount: sales.length,
    revenue: 0,
    cogs: 0,
    grossProfit: 0,

    cashCount: 0,
    cashAmount: 0,

    cardCount: 0,
    cardAmount: 0,

    // ✅ NUEVO: transfer
    transferCount: 0,
    transferAmount: 0
  };

  const byCategory = {};
  const byProduct = {};

  for (const s of sales) {
    totals.revenue += (s.total || 0);

    if (s.paymentMethod === "cash") {
      totals.cashCount += 1;
      totals.cashAmount += (s.total || 0);
    } else if (s.paymentMethod === "card") {
      totals.cardCount += 1;
      totals.cardAmount += (s.total || 0);
    } else if (s.paymentMethod === "transfer") {
      totals.transferCount += 1;
      totals.transferAmount += (s.total || 0);
    }

    for (const it of (s.items || [])) {
      const qty = it.qty ?? 0;

      const lineRevenue = (it.lineTotal ?? ((it.unitPrice ?? 0) * qty)) || 0;
      const lineCogs = ((it.unitCost ?? 0) * qty) || 0;
      const lineProfit = lineRevenue - lineCogs;

      totals.cogs += lineCogs;

      const catName = it.product?.category?.name || "Sin categoría";
      if (!byCategory[catName]) {
        byCategory[catName] = { revenue: 0, cogs: 0, profit: 0, qty: 0 };
      }
      byCategory[catName].revenue += lineRevenue;
      byCategory[catName].cogs += lineCogs;
      byCategory[catName].profit += lineProfit;
      byCategory[catName].qty += qty;

      const sku = it.product?.sku || `product_${it.productId}`;
      if (!byProduct[sku]) {
        byProduct[sku] = {
          sku,
          name: it.product?.name || `Producto ${it.productId}`,
          category: catName,
          revenue: 0,
          cogs: 0,
          profit: 0,
          qty: 0
        };
      }

      byProduct[sku].revenue += lineRevenue;
      byProduct[sku].cogs += lineCogs;
      byProduct[sku].profit += lineProfit;
      byProduct[sku].qty += qty;
    }
  }

  totals.grossProfit = totals.revenue - totals.cogs;
  const marginPct = totals.revenue > 0 ? (totals.grossProfit / totals.revenue) * 100 : 0;

  const categoryRows = Object.entries(byCategory)
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.profit - a.profit);

  const productRows = Object.values(byProduct)
    .sort((a, b) => b.profit - a.profit);

  const allProducts = await prisma.product.findMany({
    select: { costPrice: true, stock: true, active: true }
  });

  const inventory = {
    totalUnits: allProducts.reduce((a, p) => a + (p.stock || 0), 0),
    totalProducts: allProducts.length,
    activeProducts: allProducts.filter(p => p.active).length,
    totalCostValue: allProducts.reduce((a, p) => a + (p.costPrice || 0) * (p.stock || 0), 0)
  };

  // ✅ FIX: salesRows (para tu EJS)
  const salesRows = sales.map(s => ({
    id: s.id,
    createdAt: s.createdAt,
    paymentMethod: s.paymentMethod,
    total: s.total || 0
  }));

  return res.render("admin/finance", {
    mode,
    label,
    query: {
      date: asString(req.query.date) || todayStr,
      month: asString(req.query.month) || monthStr,
      start: asString(req.query.start) || todayStr,
      end: asString(req.query.end) || todayStr
    },
    totals,
    marginPct,
    inventory,
    categoryRows,
    productRows,
    salesRows,
    sales
  });
});

// ------------------------------------------------------
// FIADOS (simple)
// ------------------------------------------------------
router.get("/fiados", async (req, res) => {
  const prisma = getPrisma();

  const debtors = await prisma.debtor.findMany({
    orderBy: [{ balance: "desc" }, { name: "asc" }]
  });

  const totalDebt = debtors.reduce((a, d) => a + (d.balance || 0), 0);
  res.render("admin/fiados", { debtors, totalDebt });
});

router.post("/fiados", async (req, res) => {
  const prisma = getPrisma();

  const name = asString(req.body.name);
  const phone = asString(req.body.phone);
  const notes = asString(req.body.notes); // ✅ usa "notes"

  if (!name) {
    setFlash(req, "warning", "Nombre requerido.");
    return res.redirect("/admin/fiados");
  }

  await prisma.debtor.create({
    data: {
      name,
      phone: phone || null,
      notes: notes || null
    }
  });

  setFlash(req, "success", "Persona agregada a fiados.");
  return res.redirect("/admin/fiados");
});

router.post("/fiados/:id/adjust", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);
  const amount = asNumber(req.body.amount, 0); // + aumenta, - abona
  const reason = asString(req.body.reason); // opcional, si tienes movimientos

  if (!id || !Number.isFinite(amount) || amount === 0) {
    setFlash(req, "warning", "Monto inválido.");
    return res.redirect("/admin/fiados");
  }

  // Si tienes DebtorMovement, usa transaction; si no, solo update.
  try {
    if (prisma.debtorMovement) {
      await prisma.$transaction(async (tx) => {
        await tx.debtor.update({
          where: { id },
          data: { balance: { increment: amount } }
        });

        await tx.debtorMovement.create({
          data: { debtorId: id, amount, reason: reason || null }
        });
      });
    } else {
      await prisma.debtor.update({
        where: { id },
        data: { balance: { increment: amount } }
      });
    }

    setFlash(req, "success", "Saldo actualizado.");
  } catch (e) {
    console.error(e);
    setFlash(req, "danger", "No se pudo ajustar el saldo.");
  }

  return res.redirect("/admin/fiados");
});

router.post("/fiados/:id/delete", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);

  if (!id) return res.redirect("/admin/fiados");

  try {
    await prisma.debtor.delete({ where: { id } });
    setFlash(req, "success", "Fiado eliminado.");
  } catch (e) {
    console.error(e);
    setFlash(req, "danger", "No se pudo eliminar el fiado.");
  }

  return res.redirect("/admin/fiados");
});

// ------------------------------------------------------
// PROVEEDORES
// ------------------------------------------------------
router.get("/suppliers", async (req, res) => {
  const prisma = getPrisma();

  const suppliers = await prisma.supplier.findMany({
    orderBy: { name: "asc" },
    include: { products: true }
  });

  res.render("admin/suppliers", { suppliers });
});

// Crear proveedor
router.post("/suppliers", async (req, res) => {
  const prisma = getPrisma();

  const name = asString(req.body.name);
  if (!name) {
    setFlash(req, "warning", "Nombre requerido.");
    return res.redirect("/admin/suppliers");
  }

  const rut = asString(req.body.rut);
  const phone = asString(req.body.phone);
  const email = asString(req.body.email);
  const address = asString(req.body.address);

  // ✅ NOMBRES CORRECTOS SEGÚN PRISMA
  const bankName = asString(req.body.bankName);
  const bankAccountType = asString(req.body.bankAccountType);
  const bankAccountNumber = asString(req.body.bankAccountNumber);

  // ✅ notes (no note)
  const notes = asString(req.body.notes);

  try {
    await prisma.supplier.create({
      data: {
        name,
        rut: rut || null,
        phone: phone || null,
        email: email || null,
        address: address || null,

        bankName: bankName || null,
        bankAccountType: bankAccountType || null,
        bankAccountNumber: bankAccountNumber || null,

        notes: notes || null
      }
    });

    setFlash(req, "success", "Proveedor creado.");
  } catch (e) {
    console.error(e);

    if (e?.code === "P2002") {
      setFlash(req, "warning", "No se pudo crear: el nombre o RUT ya existe.");
      return res.redirect("/admin/suppliers");
    }

    setFlash(req, "danger", "Error al crear proveedor.");
  }

  return res.redirect("/admin/suppliers");
});

// Actualizar proveedor
router.post("/suppliers/:id/update", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);

  const name = asString(req.body.name);
  if (!id || !name) {
    setFlash(req, "warning", "Datos inválidos.");
    return res.redirect("/admin/suppliers");
  }

  const rut = asString(req.body.rut);
  const phone = asString(req.body.phone);
  const email = asString(req.body.email);
  const address = asString(req.body.address);

  const bankName = asString(req.body.bankName);
  const bankAccountType = asString(req.body.bankAccountType);
  const bankAccountNumber = asString(req.body.bankAccountNumber);

  const notes = asString(req.body.notes);

  try {
    await prisma.supplier.update({
      where: { id },
      data: {
        name,
        rut: rut || null,
        phone: phone || null,
        email: email || null,
        address: address || null,

        bankName: bankName || null,
        bankAccountType: bankAccountType || null,
        bankAccountNumber: bankAccountNumber || null,

        notes: notes || null
      }
    });

    setFlash(req, "success", "Proveedor actualizado.");
  } catch (e) {
    console.error(e);

    if (e?.code === "P2002") {
      setFlash(req, "warning", "No se pudo actualizar: el nombre o RUT ya existe.");
      return res.redirect("/admin/suppliers");
    }

    setFlash(req, "danger", "Error al actualizar proveedor.");
  }

  return res.redirect("/admin/suppliers");
});

// Eliminar proveedor (solo si no tiene productos)
router.post("/suppliers/:id/delete", async (req, res) => {
  const prisma = getPrisma();
  const id = Number(req.params.id);

  const s = await prisma.supplier.findUnique({
    where: { id },
    include: { products: true }
  });

  if (!s) return res.redirect("/admin/suppliers");

  if ((s.products || []).length > 0) {
    setFlash(req, "warning", "No se puede eliminar: el proveedor tiene productos asociados.");
    return res.redirect("/admin/suppliers");
  }

  try {
    await prisma.supplier.delete({ where: { id } });
    setFlash(req, "success", "Proveedor eliminado.");
  } catch (e) {
    console.error(e);
    setFlash(req, "danger", "No se pudo eliminar el proveedor.");
  }

  return res.redirect("/admin/suppliers");
});

module.exports = router;
