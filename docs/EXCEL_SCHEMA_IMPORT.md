# Excel-driven module and field directory

The frontend accepts the approved workbook through **Import Excel schema**. It reads the `All Module Fields` worksheet (or the first worksheet when that name is absent) and expects these headers:

- `Module`
- `Screen / Submodule`
- `Field Names (screen-specific)`
- `Common System Fields (where applicable)`

Comma-separated field names are retained in their source order. Each row becomes a screen/submodule under its parent module. The register, add-form draft, and field-setup views use this same imported row.

## Source limitations

The workbook describes field names, not field types, required/optional flags, dropdown choices, validation expressions, permissions, approval matrices, or database relationships. The UI therefore renders neutral text inputs and does not infer production validation rules.

## Production boundary

This milestone is a schema-driven frontend foundation. It does not connect to PostgreSQL, Firebase Authentication, Cloudflare Workers, R2, or Queues. Record list/create/update/delete, file upload, approval, audit, and tenant authorization remain disabled until those services and server-side policies are provisioned and verified. Do not use browser storage as the ERP transaction database.
