# Outreach and consent

Date: 2026-12-09. Issue: https://github.com/whelp99-code/BLRO-Website/issues/45.

This lane owns `tools/automation/outreach*.ts`. It uses the private `consents` collection on the shared store and does not modify that store. Snapshot rows stay hashes. `publishingEnabled` and `externalSendingEnabled` stay false.

## Runtime seam

`OutreachDeps.actionOrigin` is the local API origin, for example `http://127.0.0.1:4390`. Confirmation and unsubscribe links are `${actionOrigin}/automation/confirm` and `${actionOrigin}/automation/unsubscribe`. A public `blro.co.kr` origin is rejected for those links. `https://blro.co.kr` is used only for audience UTM links to existing public routes.

`applyOutreachAction` accepts `campaign.create`, `campaign.materialize`, `subscription.request`, `subscription.confirm`, and `subscription.unsubscribe`.

`previewOutreachToken` is the GET preview. It opens the store read-only and does not write. It returns `purpose` (`confirm` or `unsubscribe`), `advertising`, `night`, and `policyVersion` from the private record so the recipient sees the grants the operator stored. It does not return the address or either raw token. POST confirm accepts only a confirmation token. POST unsubscribe accepts only the stable unsubscribe token. The unsubscribe token cannot confirm.

## Consent

Advertising, privacy, and night are separate purpose flags. Inquiry records are not read. Privacy is required before an address is stored. The consent row, subscriber summary, eligibility, and delivery row are written in one `transact`. A withdrawal in that same transaction marks queued newsletter and confirmation rows `suppressed`. Files stay for audit. Export refuses a suppressed row.

An expired pending request rotates the confirmation token and suppresses the old confirmation grant. The unsubscribe token stays. A new advertising or night grant on a confirmed address returns the row to `pending` until the new confirmation token is posted. A downgrade suppresses queued newsletter files immediately. `consentedAt` and `policyVersion` (`local-mailing-2026-12-09`) stay on that upgrade.

## Campaigns

`campaign.create` still has only name and channel. `materializeAt` null means the operator request runs now. A future value already on the row waits for the injected clock. Status becomes `materialized` only after the locked write succeeds, including the explicit case where no subscriber is eligible. A write failure rolls the transaction back and leaves the campaign draft.

Delivery keys are `promotion:<campaign>:<article>:<revision>` and `newsletter:<campaign>:<subscriber>:<article>:<revision>`. The campaign row records the first review article as provenance because the schema has one source article.

Newsletter files are RFC 5322, with encoded non-ASCII headers, `List-Unsubscribe`, and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`. They are not claimed as DKIM-signed or externally sent.
