export type OfferLetterPayload = Record<string, unknown>;

const value = (payload: OfferLetterPayload, key: string): string => {
  const item = payload[key];
  return item === null || item === undefined ? "" : String(item).trim();
};

const clean = (input: string): string => input
  .replace(/₹/g, "INR ")
  .replace(/[–—]/g, "-")
  .replace(/[“”]/g, '"')
  .replace(/[’‘]/g, "'")
  .replace(/•/g, "-")
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^\x20-\x7E]/g, "");

const escapePdf = (input: string): string => clean(input).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

const money = (payload: OfferLetterPayload, key: string): string => {
  const raw = value(payload, key);
  if (!raw) return "";
  const amount = Number(raw);
  return Number.isFinite(amount) ? amount.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : raw;
};

type PdfLine = { text: string; bold?: boolean; size?: number; gapAfter?: number };

const wrap = (text: string, limit: number): string[] => {
  const words = clean(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? line + " " + word : word;
    if (next.length > limit && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
};

export function createOfferLetterPdf(payload: OfferLetterPayload, companyName: string, recordCode: string): Blob {
  const candidate = value(payload, "candidate") || "Candidate";
  const currency = value(payload, "currency") || "INR";
  const frequency = value(payload, "salary_frequency") || "Annual";
  const offerDate = value(payload, "offer_date") || new Date().toISOString().slice(0, 10);
  const lines: PdfLine[] = [];
  const paragraph = (text: string, bold = false, size = 10) => {
    if (!text) return;
    for (const line of wrap(text, size >= 14 ? 66 : size >= 12 ? 76 : 94)) lines.push({ text: line, bold, size });
    lines.push({ text: "", gapAfter: 4 });
  };
  const heading = (text: string) => {
    lines.push({ text: text.toUpperCase(), bold: true, size: 11, gapAfter: 18 });
  };
  const field = (label: string, key: string) => {
    const v = value(payload, key);
    if (v) paragraph(label + ": " + (["annual_ctc","fixed_ctc","variable_ctc","monthly_gross","basic_salary","hra","special_allowance","conveyance_allowance","medical_allowance","other_earnings","performance_bonus","joining_bonus","retention_bonus","other_allowances","total_cost_to_company"].includes(key) ? currency + " " + money(payload, key) : v));
  };

  paragraph(companyName || "Company Name", true, 16);
  paragraph("EMPLOYMENT OFFER LETTER", true, 15);
  paragraph("PRIVATE & CONFIDENTIAL", true, 9);
  field("Offer Reference", "offer_code");
  paragraph("Date: " + offerDate);
  paragraph("To,");
  paragraph(candidate, true, 11);
  field("Email", "candidate_email");
  field("Address", "candidate_address");
  paragraph("Subject: Offer of Employment - " + (value(payload, "designation") || value(payload, "offer_title") || "Employment Opportunity"), true, 11);
  paragraph("Dear " + candidate + ",");
  paragraph("We are pleased to offer you employment with " + (companyName || "the Company") + " on the terms and conditions set out in this letter. We appreciate your experience and the value you can bring to our team. This offer is subject to your written acceptance and completion of the applicable pre-employment requirements.");
  heading("1. Position and Employment Details");
  field("Position / Designation", "designation");
  field("Department", "department");
  field("Sub-department / Team", "sub_department");
  field("Reporting Manager", "reporting_manager");
  field("Grade / Band", "grade_band");
  field("Employment Type", "employment_type");
  field("Work Location", "work_location");
  field("Work Mode", "work_mode");
  field("Proposed Date of Joining", "proposed_joining_date");
  field("Probation Period (months)", "probation_period_months");
  field("Working Schedule", "work_schedule");
  field("Weekly Working Days", "weekly_working_days");
  heading("2. Role Overview and Key Responsibilities");
  paragraph(value(payload, "job_summary") || "You will perform the duties associated with your position and such other reasonable responsibilities as may be assigned by your reporting manager, consistent with your role and the Company's business requirements.");
  const responsibilities = value(payload, "job_responsibilities");
  if (responsibilities) paragraph(responsibilities);
  const deliverables = value(payload, "key_deliverables");
  if (deliverables) {
    paragraph("Key Deliverables", true, 10);
    paragraph(deliverables);
  }
  const expectations = value(payload, "performance_expectations");
  if (expectations) {
    paragraph("Performance Expectations", true, 10);
    paragraph(expectations);
  }
  heading("3. Compensation and Salary Structure");
  field("Annual Cost to Company", "annual_ctc");
  field("Fixed CTC", "fixed_ctc");
  field("Variable CTC", "variable_ctc");
  field("Monthly Gross Salary", "monthly_gross");
  field("Basic Salary", "basic_salary");
  field("House Rent Allowance", "hra");
  field("Special Allowance", "special_allowance");
  field("Conveyance Allowance", "conveyance_allowance");
  field("Medical Allowance", "medical_allowance");
  field("Other Earnings", "other_earnings");
  field("Performance Bonus", "performance_bonus");
  field("Joining Bonus", "joining_bonus");
  field("Retention Bonus", "retention_bonus");
  field("Other Allowances", "other_allowances");
  if (currency || frequency) paragraph("All compensation figures are denominated in " + currency + " and the stated salary frequency is " + frequency + ".");
  heading("4. Benefits and Leave");
  field("Annual Leave Entitlement", "leave_entitlement");
  field("Benefits and Perquisites", "benefits");
  field("Insurance Details", "insurance_details");
  field("Other Perquisites", "other_perquisites");
  heading("5. Employment Terms and Conditions");
  field("Notice Period (days)", "notice_period_days");
  field("Background Verification", "background_verification");
  field("Medical Fitness Requirement", "medical_fitness");
  field("Pre-Joining Documents", "document_requirements");
  field("Conditions of Employment", "offer_conditions");
  field("Confidentiality Clause", "confidentiality_clause");
  field("Non-Compete Clause", "non_compete_clause");
  field("Intellectual Property Assignment", "ip_assignment_clause");
  paragraph("Your employment will be governed by the Company's applicable policies, procedures and lawful directions, as amended from time to time. Any statutory benefits and deductions will be administered in accordance with applicable law and the Company's policies. This letter should be read together with any duly executed employment agreement and applicable policy documents.");
  heading("6. Offer Validity and Acceptance");
  field("Offer Date", "offer_date");
  field("Offer Expiry Date", "offer_expiry");
  paragraph("Please communicate your decision and return a signed copy of this offer letter on or before the expiry date stated above. If you require clarification or wish to discuss any term, please contact the HR representative before the expiry date. This offer may be treated as withdrawn if it is not accepted within the stated validity period, unless the Company confirms an extension in writing.");
  paragraph("We look forward to welcoming you to " + (companyName || "the Company") + " and wish you success in your new role.");
  paragraph("Yours sincerely,");
  paragraph(value(payload, "approved_by") || value(payload, "hr_approver") || "Authorized Signatory", true, 11);
  paragraph(companyName || "For and on behalf of the Company");
  paragraph(" ");
  paragraph("CANDIDATE ACCEPTANCE", true, 11);
  paragraph("I, " + candidate + ", confirm that I have read, understood and accept the terms and conditions of this offer of employment.");
  paragraph("Candidate Signature: ______________________________    Date: __________________");
  paragraph("Offer Reference: " + (value(payload, "offer_code") || recordCode));

  const pages: PdfLine[][] = [];
  let page: PdfLine[] = [];
  let used = 0;
  for (const item of lines) {
    const height = item.gapAfter !== undefined ? item.gapAfter : (item.size && item.size >= 14 ? 24 : item.size && item.size >= 11 ? 19 : 15);
    if (used + height > 710 && page.length) {
      pages.push(page);
      page = [];
      used = 0;
    }
    page.push(item);
    used += height;
  }
  if (page.length) pages.push(page);

  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = "<< /Type /Pages /Kids [" + pages.map((_, i) => (5 + i * 2) + " 0 R").join(" ") + "] /Count " + pages.length + " >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  pages.forEach((pageLines, index) => {
    const pageObject = 5 + index * 2;
    const contentObject = pageObject + 1;
    let y = 790;
    const commands: string[] = [];
    commands.push("0.12 0.20 0.32 rg");
    for (const item of pageLines) {
      if (item.text) {
        const size = item.size ?? 10;
        commands.push("BT /" + (item.bold ? "F2" : "F1") + " " + size + " Tf 52 " + y + " Td (" + escapePdf(item.text) + ") Tj ET");
      }
      y -= item.gapAfter !== undefined ? item.gapAfter : (item.size && item.size >= 14 ? 24 : item.size && item.size >= 11 ? 19 : 15);
    }
    commands.push("0.35 0.40 0.48 rg BT /F1 8 Tf 52 28 Td (" + escapePdf((companyName || "Company") + " | Confidential | Page " + (index + 1) + " of " + pages.length) + ") Tj ET");
    const stream = commands.join("\n");
    objects[pageObject] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + contentObject + " 0 R >>";
    objects[contentObject] = "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream";
  });

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = new TextEncoder().encode(pdf).length;
    pdf += i + " 0 obj\n" + objects[i] + "\nendobj\n";
  }
  const xrefOffset = new TextEncoder().encode(pdf).length;
  pdf += "xref\n0 " + objects.length + "\n0000000000 65535 f \n";
  for (let i = 1; i < objects.length; i++) pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  pdf += "trailer\n<< /Size " + objects.length + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF";
  return new Blob([new TextEncoder().encode(pdf)], { type: "application/pdf" });
}
