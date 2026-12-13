import type { AutomationAction, Campaign, DeliverySummary } from "../../lib/automation/contracts.ts"
import { AutomationError } from "./errors.ts"
import { createCampaign, materializeCampaign } from "./outreach-campaign.ts"
import { changeConsent, requestSubscription } from "./outreach-consent.ts"
import type { ConsentChange, OutreachDeps } from "./outreach-types.ts"

export type { OutreachDeps, TokenPreview, ConsentChange } from "./outreach-types.ts"
export { exportDeliveryArtifact } from "./outreach-delivery.ts"
export { previewOutreachToken } from "./outreach-consent.ts"

type OutreachAction = Extract<
  AutomationAction,
  { type: "campaign.create" | "campaign.materialize" | "subscription.request" | "subscription.confirm" | "subscription.unsubscribe" }
>

export function applyOutreachAction(
  deps: OutreachDeps,
  action: OutreachAction,
): DeliverySummary | Campaign | ConsentChange {
  switch (action.type) {
    case "campaign.create":
      return createCampaign(deps, action.name, action.channel)
    case "campaign.materialize":
      return materializeCampaign(deps, action.campaignId)
    case "subscription.request":
      return requestSubscription(deps, action.email, action.consent)
    case "subscription.confirm":
      return changeConsent(deps, action.token, "confirmed")
    case "subscription.unsubscribe":
      return changeConsent(deps, action.token, "withdrawn")
    default:
      return assertNever(action)
  }
}

function assertNever(value: never): never {
  throw new AutomationError("action-unknown", `unsupported outreach action ${String(value)}`)
}
