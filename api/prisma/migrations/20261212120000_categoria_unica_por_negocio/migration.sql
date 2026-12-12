-- El nombre de categoría era único en toda la plataforma: el segundo negocio no podía crear "Lácteos".
DROP INDEX "Category_name_key";
CREATE UNIQUE INDEX "Category_businessId_name_key" ON "Category"("businessId", "name");
