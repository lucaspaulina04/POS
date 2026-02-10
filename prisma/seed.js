const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const bebidas = await prisma.category.upsert({
    where: { name: "Bebidas" },
    update: {},
    create: { name: "Bebidas" }
  });

  const snacks = await prisma.category.upsert({
    where: { name: "Snacks" },
    update: {},
    create: { name: "Snacks" }
  });

  const abarrotes = await prisma.category.upsert({
    where: { name: "Abarrotes" },
    update: {},
    create: { name: "Abarrotes" }
  });

  // IMPORTANTE: price -> salePrice, y agrega costPrice
  const products = [
    { name: "Agua 500ml",    sku: "AGUA500",  salePrice: 800,  costPrice: 500,  stock: 20, categoryId: bebidas.id,   active: true },
    { name: "Bebida 1.5L",   sku: "BEB1500",  salePrice: 1800, costPrice: 1300, stock: 12, categoryId: bebidas.id,   active: true },
    { name: "Papas fritas",  sku: "PAPAS01",  salePrice: 1200, costPrice: 800,  stock: 15, categoryId: snacks.id,    active: true },
    { name: "Galletas",      sku: "GALL01",   salePrice: 900,  costPrice: 600,  stock: 18, categoryId: snacks.id,    active: true },
    { name: "Arroz 1kg",     sku: "ARROZ1",   salePrice: 1500, costPrice: 1100, stock: 10, categoryId: abarrotes.id, active: true }
  ];

  for (const p of products) {
    await prisma.product.upsert({
      where: { sku: p.sku },
      update: {
        name: p.name,
        salePrice: p.salePrice,
        costPrice: p.costPrice,
        stock: p.stock,
        categoryId: p.categoryId,
        active: p.active
      },
      create: p
    });
  }

  console.log("✅ Seed completado");
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (e) => {
    console.error("❌ Seed error:", e);
    await prisma.$disconnect();
    process.exit(1);
  });
