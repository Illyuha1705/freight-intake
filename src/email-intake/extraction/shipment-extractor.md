# Extract shipment details

Extract the origin and destination as stated, such as an airport code or a place name. Extract the mode of the requested main shipment when explicit. Use air, ocean, road, rail, or other for an explicitly requested mode outside those categories. Use null if the mode is unclear.

Extract an explicitly stated total gross or unlabeled total shipment weight. Preserve the number. Use the matching weight code from the schema, such as kg for kilograms or lb for pounds. Leave the total empty when the email only gives per-package, net, volumetric, or chargeable weight. Use null for a missing or unrecognized weight unit.

Extract one package's length, width, and height in the stated order and use the matching dimension code from the schema, such as cm for centimeters or in for inches. Use null for unavailable or ambiguous values and for unrecognized dimension units. When packages have conflicting dimensions and the request gives no single set to use, return null for dimensions.

Include the source phrase for the weight and dimensions when you extract them. Use null for the entire weight or dimensions object if the email gives no usable detail for it.
