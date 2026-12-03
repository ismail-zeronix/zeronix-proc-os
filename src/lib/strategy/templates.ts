/**
 * The template library: twelve categories, each with the usual steps. A template makes an editable plan (its steps
 * become tasks) or task (its steps become subtasks). They are copied into strategy_templates (data.ts
 * ensureTemplates) and from then on the founders rename them, change the steps, switch them off or add their own in
 * Strategy › Settings; a key already there is never touched by code again.
 */
export interface StarterTemplate {
  key: string;
  label: string;
  description: string;
  steps: string[];
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  { key: "finance", label: "Finance", description: "Money: cash, costs, collections, the books", steps: ["Reconcile sales records", "Reconcile purchase records", "Verify operating expenses", "Calculate gross profit", "Prepare the monthly P&L", "Review and approve the report"] },
  { key: "sales", label: "Sales", description: "Selling more, or selling better", steps: ["Set the target", "List the accounts to call", "Agree the weekly call and quote numbers", "Review results every week"] },
  { key: "purchase", label: "Purchase", description: "Suppliers, buying terms and stock", steps: ["Compare at least three suppliers", "Agree terms and credit", "Set the approval rule", "Review prices every month"] },
  { key: "marketing", label: "Marketing", description: "A campaign or channel, with a capped budget", steps: ["Define the offer", "Agree the budget cap", "Run it with conversion tracking", "Decide: stop or scale"] },
  { key: "hiring", label: "Hiring", description: "A new person for the team", steps: ["Write the business case", "Agree the budget", "Interview", "Onboard", "Review after 3 months"] },
  { key: "technology", label: "Technology", description: "Systems, software and tools we use", steps: ["Describe the need", "Pick the tool", "Set it up", "Train the team", "Check it is used"] },
  { key: "partnership", label: "Partnerships", description: "A brand, distributor or partner to work with", steps: ["Join the partner program", "Onboard with the distributor", "Close the first eligible deal", "Review the outcome"] },
  { key: "product", label: "Product Development", description: "A new product or offer going live", steps: ["Define the product", "Set the price", "Prepare the launch", "Launch", "Review the first month"] },
  { key: "service", label: "Service Development", description: "A new service to sell", steps: ["Define the service", "Price it", "Write the scope sheet", "Sell it to a first customer"] },
  { key: "weakness", label: "Weaknesses", description: "Something we do badly or not at all", steps: ["Find the cause", "Propose a fix", "Agree the fix", "Put the fix in place"] },
  { key: "suggestion", label: "Suggestions", description: "An idea worth trying", steps: ["Describe the idea", "Agree whether to try it", "Try it", "Decide: keep or drop"] },
  { key: "change", label: "Things to Change", description: "A habit, process or rule to change", steps: ["Describe the change", "Agree it", "Make the change", "Check it stuck"] },
];
