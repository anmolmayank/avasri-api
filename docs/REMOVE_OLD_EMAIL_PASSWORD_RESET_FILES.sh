#!/usr/bin/env bash
set -euo pipefail

# Run manually from the avasri-api repository root after applying the new patch.
rm -f src/models/password-reset-token.model.ts \
  src/repositories/password-reset-token.repository.ts \
  src/clients/admin-password-reset-email.client.ts

echo "Removed obsolete email-based Admin password-reset source files."
echo "Also remove ADMIN_APP_BASE_URL, RESEND_API_KEY and EMAIL_FROM from .env if previously added."
