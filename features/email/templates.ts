export const TEMPLATE_VARIABLES = [
  "{{candidate_name}}",
  "{{candidate_email}}",
  "{{job_title}}",
  "{{job_department}}",
  "{{job_location}}",
  "{{company_name}}",
  "{{sender_name}}",
] as const;

export type EmailTemplateVariable = (typeof TEMPLATE_VARIABLES)[number];

export type EmailTemplateVariables = {
  candidate_name?: string;
  candidate_email?: string;
  job_title?: string;
  job_department?: string;
  job_location?: string;
  company_name?: string;
  sender_name?: string;
};

const TEMPLATE_TOKENS: ReadonlyArray<
  readonly [EmailTemplateVariable, keyof EmailTemplateVariables]
> = [
  ["{{candidate_name}}", "candidate_name"],
  ["{{candidate_email}}", "candidate_email"],
  ["{{job_title}}", "job_title"],
  ["{{job_department}}", "job_department"],
  ["{{job_location}}", "job_location"],
  ["{{company_name}}", "company_name"],
  ["{{sender_name}}", "sender_name"],
];

export function renderEmailTemplate(
  text: string,
  vars: EmailTemplateVariables,
): string {
  let output = text;
  for (const [token, key] of TEMPLATE_TOKENS) {
    const replacement = vars[key] ?? "";
    // Pass a replacer function so `$` sequences inside user values are never interpreted.
    output = output.replaceAll(token, () => replacement);
  }
  return output;
}
