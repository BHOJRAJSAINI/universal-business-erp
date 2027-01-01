export type MasterFieldSeed = { key: string; label: string; type?: string; required?: boolean; unique?: boolean; options?: string[]; reference?: string; dependency?: Record<string, unknown>; validation?: Record<string, unknown> };
export type MasterSeed = { moduleKey: string; moduleName: string; groupKey: string; groupName: string; key: string; name: string; description: string; prefix: string; fields: MasterFieldSeed[] };
const common: MasterFieldSeed[] = [
 {key:"display_name",label:"Display Name"},
 {key:"description",label:"Description",type:"textarea"},
 {key:"status",label:"Status",type:"select",options:["Active","Inactive"]},
 {key:"effective_from",label:"Effective From",type:"date"},
 {key:"effective_to",label:"Effective To",type:"date"}
];
const f=(key:string,label:string,type="text",required=false,extra:Partial<MasterFieldSeed>={}):MasterFieldSeed=>({key,label,type,required,...extra});
const make=(moduleKey:string,moduleName:string,groupKey:string,groupName:string,defs:Array<[string,string,string,MasterFieldSeed[]]>):MasterSeed[]=>defs.map(([key,name,prefix,fields])=>({moduleKey,moduleName,groupKey,groupName,key,name,prefix,description:name+" master and configuration",fields:[...common,...fields]}));
export const MASTER_SEEDS: MasterSeed[] = [
 ...make("company","Organization & Company Management","organization","Organization & Company Masters",[
 ["company_type","Company Types","COM-",[f("legal_form","Legal Form","select",true,{options:["Private Limited","Public Limited","LLP","Partnership","Proprietorship","Trust","Other"]}),f("industry","Industry"),f("country","Country")]],
 ["branch_type","Branch Types","BRT-",[f("branch_category","Branch Category"),f("is_operational","Operational","boolean")]],
 ["business_unit","Business Units","BU-",[f("company","Company","reference",true,{reference:"company_profile"}),f("manager","Business Head")]],
 ["location","Business Locations","LOC-",[f("address","Address","textarea"),f("city","City"),f("state","State"),f("postal_code","Postal Code"),f("country","Country")]]
 ]),
 ...make("admin","User & Administration","administration","User & Administration Masters",[
 ["user_roles","User Roles","ROL-",[f("permissions","Permission Set","multiselect"),f("data_scope","Data Scope","select",true,{options:["Tenant","Company","Branch","Own Records"]})]],
 ["departments","Departments","DEP-",[f("parent_department","Parent Department","reference",false,{reference:"departments"}),f("department_head","Department Head")]],
 ["document_series","Document Numbering Series","SER-",[f("document_type","Document Type","text",true,{unique:true}),f("prefix","Prefix"),f("padding","Padding","number"),f("reset_frequency","Reset Frequency","select",false,{options:["Never","Yearly","Financial Year","Monthly"]})]]
 ]),
 ...make("crm","Customer & CRM","customer_crm","Customer & CRM Masters",[
 ["customer_groups","Customer Groups","CGR-",[f("credit_days","Credit Days","number"),f("credit_limit","Credit Limit","decimal"),f("price_list","Default Price List","reference",false,{reference:"price_lists"})]],
 ["customer_categories","Customer Categories","CCA-",[f("tax_treatment","Tax Treatment","select",false,{options:["Registered","Unregistered","Composition","Export","SEZ"]}),f("risk_class","Risk Class")]],
 ["lead_sources","Lead Sources","LDS-",[f("channel","Channel"),f("campaign","Campaign")]],
 ["lead_stages","Lead Stages","LST-",[f("probability","Probability %","number"),f("is_won","Won Stage","boolean"),f("is_lost","Lost Stage","boolean")]],
 ["customer_profile","Customers","CUS-",[f("customer_code","Customer Code","text",true,{unique:true}),f("legal_name","Legal Name","text",true),f("gstin","GSTIN"),f("pan","PAN"),f("email","Email","email"),f("phone","Phone","phone"),f("billing_address","Billing Address","textarea"),f("shipping_address","Shipping Address","textarea"),f("payment_terms","Payment Terms","reference",false,{reference:"payment_terms"}),f("currency","Currency","reference",false,{reference:"currencies"})]]
 ]),
 ...make("purchase","Vendor & Supplier / Purchase","supplier_purchase","Vendor, Supplier & Purchase Masters",[
 ["supplier_groups","Supplier Groups","SGR-",[f("payment_terms","Payment Terms","reference",false,{reference:"payment_terms"}),f("default_currency","Default Currency","reference",false,{reference:"currencies"})]],
 ["supplier_profile","Suppliers & Vendors","SUP-",[f("supplier_code","Supplier Code","text",true,{unique:true}),f("legal_name","Legal Name","text",true),f("gstin","GSTIN"),f("pan","PAN"),f("email","Email","email"),f("phone","Phone","phone"),f("payment_terms","Payment Terms","reference",false,{reference:"payment_terms"}),f("bank_details","Bank Details","textarea")]],
 ["purchase_types","Purchase Types","PTY-",[f("document_flow","Document Flow"),f("approval_required","Approval Required","boolean")]],
 ["purchase_reasons","Purchase Reasons","PRS-",[f("reason_category","Reason Category")]]
 ]),
 ...make("vendor","Vendor & Supplier Management","vendor_supplier","Vendor & Supplier Masters",[
 ["supplier_segments","Supplier Segments","SSG-",[f("segment_type","Segment Type"),f("risk_rating","Risk Rating","select",false,{options:["Low","Medium","High"]})]],
 ["supplier_types","Supplier Types","STY-",[f("supplier_class","Supplier Class"),f("requires_qualification","Qualification Required","boolean")]],
 ["supplier_compliance","Supplier Compliance Categories","SCP-",[f("required_documents","Required Documents","multiselect"),f("review_frequency","Review Frequency")]]
 ]),\n ...make("item","Item & Product Management","item_product","Item & Product Masters",[
 ["product_lines","Product Lines","PLN-",[f("category","Category","reference",false,{reference:"item_categories"}),f("brand","Brand","reference",false,{reference:"item_brands"})]],
 ["product_sizes","Product Sizes","SIZ-",[f("size_system","Size System"),f("sort_order","Sort Order","number")]],
 ["product_colors","Product Colors","CLR-",[f("color_code","Color Code"),f("hex_code","HEX Color")]],
 ["packaging_types","Packaging Types","PKG-",[f("pack_size","Pack Size","decimal"),f("pack_uom","Pack UOM","reference",false,{reference:"uom"})]]
 ]),\n ...make("inventory","Item & Product / Inventory","item_inventory","Item, Product & Inventory Masters",[
 ["item_categories","Item Categories","ICG-",[f("parent_category","Parent Category","reference",false,{reference:"item_categories"}),f("inventory_account","Inventory Ledger","reference",false,{reference:"chart_of_accounts"})]],
 ["item_brands","Brands","BRD-",[f("manufacturer","Manufacturer"),f("website","Website","url")]],
 ["uom","Units of Measure","UOM-",[f("unit_symbol","Unit Symbol","text",true,{unique:true}),f("unit_type","Unit Type","select",true,{options:["Quantity","Weight","Length","Area","Volume","Time","Other"]}),f("decimal_places","Decimal Places","number")]],
 ["item_profile","Items & Products","ITM-",[f("sku","SKU / Item Code","text",true,{unique:true}),f("item_type","Item Type","select",true,{options:["Goods","Service","Raw Material","Finished Good","Semi Finished","Consumable","Asset"]}),f("category","Category","reference",false,{reference:"item_categories"}),f("brand","Brand","reference",false,{reference:"item_brands"}),f("uom","Base UOM","reference",true,{reference:"uom"}),f("hsn_sac","HSN / SAC","reference",false,{reference:"hsn_sac"}),f("tax_code","Tax Code","reference",false,{reference:"tax_codes"}),f("purchase_rate","Purchase Rate","decimal"),f("sales_rate","Sales Rate","decimal"),f("reorder_level","Reorder Level","decimal"),f("barcode","Barcode","text",false,{unique:true}),f("track_batch","Track Batch","boolean"),f("track_serial","Track Serial","boolean")]],
 ["price_lists","Price Lists","PRL-",[f("currency","Currency","reference",false,{reference:"currencies"}),f("valid_from","Valid From","date"),f("valid_to","Valid To","date")]],
 ["item_attributes","Product Attributes & Variants","ATR-",[f("attribute_type","Attribute Type","select",true,{options:["Size","Color","Style","Material","Model","Custom"]}),f("values","Allowed Values","multiselect")]]
 ]),
 ...make("sales","Sales","sales_masters","Sales Masters",[
 ["sales_types","Sales Types","SLT-",[f("tax_inclusive","Tax Inclusive","boolean"),f("approval_required","Approval Required","boolean")]],
 ["sales_channels","Sales Channels","SCH-",[f("channel_type","Channel Type","select",false,{options:["Direct","Dealer","Distributor","Retail","Online","Marketplace"]})]],
 ["discount_rules","Discount Rules","DSC-",[f("discount_type","Discount Type","select",true,{options:["Percentage","Fixed"]}),f("discount_value","Discount Value","decimal"),f("maximum_discount","Maximum Discount","decimal")]],
 ["sales_reasons","Sales Return Reasons","SRR-",[f("reason_category","Reason Category")]]
 ]),
 ...make("warehouse","Warehouse & Logistics","warehouse_logistics","Warehouse & Logistics Masters",[
 ["warehouse_types","Warehouse Types","WHT-",[f("temperature_controlled","Temperature Controlled","boolean"),f("warehouse_category","Category")]],
 ["warehouse_profile","Warehouses","WH-",[f("warehouse_code","Warehouse Code","text",true,{unique:true}),f("address","Address","textarea"),f("manager","Warehouse Manager"),f("branch","Branch","reference",false,{reference:"branch_type"}),f("is_default","Default Warehouse","boolean")]],
 ["bin_locations","Bin / Rack / Shelf Locations","BIN-",[f("warehouse","Warehouse","reference",true,{reference:"warehouse_profile"}),f("zone","Zone"),f("rack","Rack"),f("shelf","Shelf"),f("capacity","Capacity","decimal")]],
 ["transporters","Transporters & Carriers","TRN-",[f("contact_person","Contact Person"),f("phone","Phone","phone"),f("gstin","GSTIN"),f("tracking_url","Tracking URL","url")]],
 ["vehicle_types","Vehicle Types","VHT-",[f("capacity","Load Capacity","decimal"),f("capacity_unit","Capacity Unit","reference",false,{reference:"uom"})]]
 ]),
 ...make("finance","Finance & Accounting","finance_accounting","Finance & Accounting Masters",[
 ["account_groups","Account Groups","AGP-",[f("account_class","Account Class","select",true,{options:["Assets","Liabilities","Equity","Income","Expenses"]}),f("normal_balance","Normal Balance","select",true,{options:["Debit","Credit"]})]],
 ["chart_of_accounts","Chart of Accounts","COA-",[f("account_code","Ledger Code","text",true,{unique:true}),f("account_type","Account Type","select",true,{options:["Assets","Liabilities","Equity","Income","Expenses"]}),f("parent_ledger","Parent Ledger","reference",false,{reference:"chart_of_accounts"}),f("normal_balance","Normal Balance","select",false,{options:["Debit","Credit"]}),f("is_control","Control Account","boolean")]],
 ["cost_centres","Cost Centres","CC-",[f("parent_cost_centre","Parent Cost Centre","reference",false,{reference:"cost_centres"}),f("manager","Manager")]],
 ["financial_years","Financial Years","FY-",[f("start_date","Start Date","date",true),f("end_date","End Date","date",true),f("is_current","Current Year","boolean")]],
 ["budget_heads","Budget Heads","BHD-",[f("ledger","Ledger","reference",false,{reference:"chart_of_accounts"}),f("budget_type","Budget Type")]]
 ]),
 ...make("gst","GST & Taxation","gst_tax","GST & Taxation Masters",[
 ["tax_codes","Tax Codes","TAX-",[f("tax_type","Tax Type","select",true,{options:["GST","IGST","CGST","SGST","CESS","TDS","TCS","VAT","Other"]}),f("rate","Tax Rate %","decimal",true),f("cess_rate","Cess Rate %","decimal"),f("input_credit","Input Credit Eligible","boolean"),f("effective_from","Effective From","date",true)]],
 ["hsn_sac","HSN / SAC Codes","HSN-",[f("code","HSN / SAC Code","text",true,{unique:true}),f("description","Description","textarea"),f("goods_service","Goods / Service","select",false,{options:["Goods","Services"]}),f("gst_rate","GST Rate","reference",false,{reference:"tax_codes"})]],
 ["place_of_supply","Places of Supply","POS-",[f("state_code","State Code"),f("state_name","State Name","text",true),f("gst_state_code","GST State Code")]],
 ["tds_sections","TDS Sections","TDS-",[f("section_code","Section Code","text",true),f("rate","Rate %","decimal"),f("threshold","Threshold","decimal")]]
 ]),
 ...make("banking","Banking & Payments","banking_payments","Banking & Payment Masters",[
 ["banks","Banks","BNK-",[f("ifsc_prefix","IFSC Prefix"),f("swift_code","SWIFT Code"),f("country","Country")]],
 ["payment_modes","Payment Modes","PMD-",[f("mode_type","Mode Type","select",true,{options:["Cash","Bank","UPI","Card","Cheque","Wallet","Gateway"]}),f("requires_reference","Requires Reference","boolean")]],
 ["payment_terms","Payment Terms","PTY-",[f("credit_days","Credit Days","number"),f("early_discount","Early Payment Discount %","decimal"),f("due_rule","Due Rule")]],
 ["currencies","Currencies","CUR-",[f("iso_code","ISO Currency Code","text",true,{unique:true}),f("symbol","Symbol"),f("decimal_places","Decimal Places","number"),f("exchange_rate","Default Exchange Rate","decimal")]]
 ]),
 ...make("hr","HR & Employee","hr_employee","HR & Employee Masters",[
 ["employee_profile","Employees","EMP-",[f("employee_code","Employee Code","text",true,{unique:true}),f("first_name","First Name","text",true),f("last_name","Last Name"),f("email","Email","email"),f("phone","Phone","phone"),f("department","Department","reference",false,{reference:"departments"}),f("designation","Designation","reference",false,{reference:"designations"}),f("branch","Branch"),f("joining_date","Joining Date","date")]],
 ["designations","Designations","DES-",[f("department","Department","reference",false,{reference:"departments"}),f("grade","Grade")]],
 ["employee_grades","Employee Grades","GRD-",[f("grade_level","Grade Level","number"),f("pay_band","Pay Band")]],
 ["employment_types","Employment Types","ETY-",[f("probation_days","Probation Days","number"),f("notice_days","Notice Period Days","number")]],
 ["shifts","Work Shifts","SHF-",[f("start_time","Start Time"),f("end_time","End Time"),f("grace_minutes","Grace Minutes","number"),f("weekly_off","Weekly Off","multiselect")]]
 ]),
 ...make("payroll","Payroll","payroll_masters","Payroll Masters",[
 ["salary_components","Salary Components","SAL-",[f("component_type","Earning / Deduction","select",true,{options:["Earning","Deduction","Employer Contribution"]}),f("calculation_type","Calculation Type","select",false,{options:["Fixed","Percentage","Formula"]}),f("taxable","Taxable","boolean")]],
 ["pay_grades","Pay Grades","PAY-",[f("basic_min","Minimum Basic","decimal"),f("basic_max","Maximum Basic","decimal"),f("currency","Currency","reference",false,{reference:"currencies"})]],
 ["pay_cycles","Pay Cycles","PCY-",[f("frequency","Frequency","select",true,{options:["Weekly","Fortnightly","Monthly"]}),f("pay_day","Pay Day","number")]]
 ]),
 ...make("attendance","Attendance & Leave","attendance_leave","Attendance & Leave Masters",[
 ["leave_types","Leave Types","LEV-",[f("annual_quota","Annual Quota","decimal"),f("carry_forward","Carry Forward","boolean"),f("paid_leave","Paid Leave","boolean")]],
 ["holiday_calendars","Holiday Calendars","HOL-",[f("calendar_year","Calendar Year","number"),f("branch","Branch"),f("holidays","Holiday Dates","textarea")]],
 ["attendance_policies","Attendance Policies","ATP-",[f("late_grace_minutes","Late Grace Minutes","number"),f("half_day_hours","Half Day Hours","decimal"),f("overtime_enabled","Overtime Enabled","boolean")]]
 ]),
 ...make("recruitment","Recruitment & Training","recruitment_training","Recruitment & Training Masters",[
 ["job_positions","Job Positions","JOB-",[f("department","Department","reference",false,{reference:"departments"}),f("experience_years","Experience Years","number"),f("education","Education Requirement")]],
 ["training_categories","Training Categories","TRC-",[f("validity_months","Validity Months","number"),f("mandatory","Mandatory","boolean")]]
 ]),
 ...make("manufacturing","Manufacturing & Production","manufacturing","Manufacturing & Production Masters",[
 ["work_centres","Work Centres","WCT-",[f("capacity_per_hour","Capacity Per Hour","decimal"),f("cost_per_hour","Cost Per Hour","decimal"),f("location","Location")]],
 ["bom_types","BOM Types","BOM-",[f("bom_category","BOM Category"),f("revision_control","Revision Control","boolean")]],
 ["production_stages","Production Stages","PST-",[f("sequence","Sequence","number"),f("work_centre","Work Centre","reference",false,{reference:"work_centres"}),f("quality_gate","Quality Gate","boolean")]],
 ["scrap_reasons","Scrap Reasons","SCR-",[f("scrap_category","Scrap Category"),f("recoverable","Recoverable","boolean")]]
 ]),
 ...make("quality","Quality Control","quality_control","Quality Control Masters",[
 ["inspection_types","Inspection Types","INS-",[f("inspection_stage","Inspection Stage"),f("sampling_plan","Sampling Plan"),f("mandatory","Mandatory","boolean")]],
 ["defect_categories","Defect Categories","DEF-",[f("severity","Severity","select",false,{options:["Minor","Major","Critical"]}),f("disposition","Disposition")]],
 ["quality_standards","Quality Standards","QST-",[f("standard_code","Standard Code"),f("revision","Revision"),f("valid_until","Valid Until","date")]]
 ]),
 ...make("projects","Project Management","project_management","Project Management Masters",[
 ["project_types","Project Types","PRT-",[f("billing_method","Billing Method","select",false,{options:["Fixed Price","Time & Material","Milestone"]})]],
 ["task_types","Task Types","TSK-",[f("default_hours","Default Hours","decimal"),f("billable","Billable","boolean")]],
 ["project_statuses","Project Statuses","PJS-",[f("is_closed","Closed Status","boolean"),f("is_success","Successful","boolean")]]
 ]),
 ...make("service","Service & Maintenance","service_maintenance_catalog","Service & Maintenance Configuration",[
 ["service_types","Service Types","SVT-",[f("service_category","Service Category"),f("default_sla","Default SLA Hours","number"),f("warranty_applicable","Warranty Applicable","boolean")]],
 ["service_contract_types","Service Contract Types","SCT-",[f("billing_cycle","Billing Cycle"),f("renewal_required","Renewal Required","boolean")]],
 ["maintenance_plans","Preventive Maintenance Plans","MPL-",[f("frequency","Frequency"),f("checklist","Checklist","textarea"),f("estimated_hours","Estimated Hours","decimal")]]
 ]),\n ...make("support","Service & Maintenance","service_maintenance","Service & Maintenance Masters",[
 ["service_categories","Service Categories","SVC-",[f("response_sla_hours","Response SLA Hours","number"),f("resolution_sla_hours","Resolution SLA Hours","number")]],
 ["maintenance_types","Maintenance Types","MNT-",[f("frequency","Frequency"),f("checklist","Checklist","textarea")]],
 ["ticket_priorities","Ticket Priorities","TPR-",[f("priority_level","Priority Level","number"),f("response_minutes","Response Minutes","number"),f("resolution_minutes","Resolution Minutes","number")]]
 ]),
 ...make("assets","Fixed Assets","fixed_assets","Fixed Asset Masters",[
 ["asset_categories","Asset Categories","ASC-",[f("depreciation_method","Depreciation Method","select",false,{options:["Straight Line","Written Down Value","Units of Production"]}),f("useful_life_years","Useful Life Years","number"),f("asset_ledger","Asset Ledger","reference",false,{reference:"chart_of_accounts"})]],
 ["asset_locations","Asset Locations","ASL-",[f("branch","Branch"),f("custodian","Custodian")]],
 ["depreciation_books","Depreciation Books","DPB-",[f("book_type","Book Type"),f("rate","Depreciation Rate %","decimal")]]
 ]),
 ...make("documents","Document Management","document_management","Document Management Masters",[
 ["document_types","Document Types","DTP-",[f("allowed_extensions","Allowed Extensions","multiselect"),f("max_size_mb","Maximum Size MB","number"),f("retention_years","Retention Years","number")]],
 ["document_categories","Document Categories","DCT-",[f("parent_category","Parent Category","reference",false,{reference:"document_categories"}),f("confidentiality","Confidentiality")]]
 ]),
 ...make("workflow","Workflow & Approval","workflow_approval","Workflow & Approval Masters",[
 ["approval_types","Approval Types","APT-",[f("approval_module","Module"),f("approval_limit","Approval Limit","decimal"),f("levels","Approval Levels","number")]],
 ["workflow_statuses","Workflow Statuses","WFS-",[f("is_terminal","Terminal Status","boolean"),f("is_success","Successful","boolean")]],
 ["escalation_rules","Escalation Rules","ESC-",[f("after_hours","Escalate After Hours","number"),f("notify_role","Notify Role")]]
 ]),
 ...make("mis","MIS & Reporting","mis_reporting","MIS & Reporting Masters",[
 ["kpi_categories","KPI Categories","KPI-",[f("formula","Formula / Definition","textarea"),f("target_value","Target Value","decimal"),f("unit","Unit")]],
 ["report_categories","Report Categories","RPC-",[f("report_area","Report Area"),f("default_format","Default Format")]]
 ]),
 ...make("communications","Communication & Notification","communication","Communication & Notification Masters",[
 ["notification_types","Notification Types","NTF-",[f("channel","Channel","multiselect"),f("template","Default Template")]],
 ["message_templates","Message Templates","MSG-",[f("channel","Channel","select",true,{options:["Email","SMS","WhatsApp","In-app"]}),f("subject","Subject"),f("body","Message Body","textarea",true)]]
 ]),
 ...make("ecommerce","E-Commerce","ecommerce","E-Commerce Masters",[
 ["sales_platforms","Sales Platforms","SPL-",[f("platform_type","Platform Type"),f("api_reference","Integration Reference")]],
 ["fulfillment_methods","Fulfilment Methods","FUL-",[f("carrier","Carrier","reference",false,{reference:"transporters"}),f("delivery_days","Delivery Days","number")]]
 ]),
 ...make("pos","POS & Retail","pos_retail","POS & Retail Masters",[
 ["pos_terminals","POS Terminals","POT-",[f("branch","Branch"),f("warehouse","Warehouse","reference",false,{reference:"warehouse_profile"}),f("cash_account","Cash Ledger","reference",false,{reference:"chart_of_accounts"})]],
 ["cash_register_types","Cash Register Types","CRT-",[f("opening_float","Opening Float","decimal"),f("currency","Currency","reference",false,{reference:"currencies"})]]
 ]),
 ...make("export-import","Import & Export","import_export","Import & Export Masters",[
 ["incoterms","Incoterms","INC-",[f("responsibility","Responsibility","textarea"),f("transport_mode","Transport Mode")]],
 ["ports","Ports & Customs Locations","POR-",[f("country","Country"),f("port_code","Port Code"),f("port_type","Port Type")]],
 ["customs_codes","Customs Tariff Codes","CUS-",[f("tariff_code","Tariff Code","text",true,{unique:true}),f("duty_rate","Duty Rate %","decimal")]]
 ]),
 ...make("compliance","Compliance & Legal","compliance_registry","Compliance & Legal Configuration",[
 ["compliance_frameworks","Compliance Frameworks","CFW-",[f("jurisdiction","Jurisdiction"),f("review_frequency","Review Frequency"),f("evidence_required","Evidence Required","boolean")]],
 ["filing_calendars","Statutory Filing Calendars","FCL-",[f("filing_type","Filing Type"),f("frequency","Frequency"),f("due_day","Due Day","number"),f("authority","Authority")]],
 ["legal_entities","Legal Entities","LGE-",[f("registration_no","Registration Number"),f("incorporation_date","Incorporation Date","date"),f("registered_address","Registered Address","textarea")]]
 ]),\n ...make("legal","Compliance & Legal","compliance_legal","Compliance & Legal Masters",[
 ["regulatory_authorities","Regulatory Authorities","REG-",[f("jurisdiction","Jurisdiction"),f("website","Website","url")]],
 ["license_types","License Types","LIC-",[f("renewal_frequency","Renewal Frequency"),f("issuing_authority","Issuing Authority")]],
 ["contract_types","Contract Types","CNT-",[f("renewal_notice_days","Renewal Notice Days","number"),f("approval_required","Approval Required","boolean")]]
 ]),
 ...make("system","System Configuration","system_configuration","System Configuration Masters",[
 ["countries","Countries","CTY-",[f("iso2","ISO-2 Code","text",true,{unique:true}),f("iso3","ISO-3 Code"),f("phone_code","Phone Code")]],
 ["states","States / Provinces","STA-",[f("country","Country","reference",true,{reference:"countries"}),f("state_code","State Code")]],
 ["cities","Cities","CITY-",[f("country","Country","reference",false,{reference:"countries"}),f("state","State","reference",false,{reference:"states",dependency:{field:"country",targetField:"country"}}),f("postal_code","Postal Code")]],
 ["languages","Languages","LAN-",[f("locale","Locale","text",true,{unique:true}),f("direction","Text Direction","select",false,{options:["LTR","RTL"]})]],
 ["units","Time Zones & Locales","TZ-",[f("utc_offset","UTC Offset"),f("date_format","Date Format"),f("time_format","Time Format")]]
 ])
];
