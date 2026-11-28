// Single source of truth for the product types allowed by the CHECK constraint on products.product_type in
// db/schema.sql (the column is nullable: NULL means "not set", shown and sorted like "other"). Keep the two in sync.
// Listed in a common application order, which is also the order of the steps on the Routines page.
const PRODUCT_TYPES = ['cleanser', 'toner', 'essence', 'serum', 'treatment', 'eye-cream', 'moisturiser', 'oil', 'sunscreen', 'mask', 'other'];

module.exports = { PRODUCT_TYPES };
