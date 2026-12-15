/**
 * Punjab ITI Directory & Trades Master Data
 * Covers all 23 Districts of Punjab.
 */

window.PUNJAB_DISTRICTS = [
  "AMRITSAR",
  "BARNALA",
  "BATHINDA",
  "FARIDKOT",
  "FATEHGARH SAHIB",
  "FAZILKA",
  "FEROZEPUR",
  "GURDASPUR",
  "HOSHIARPUR",
  "JALANDHAR",
  "KAPURTHALA",
  "LUDHIANA",
  "MALERKOTLA",
  "MANSA",
  "MOGA",
  "PATHANKOT",
  "PATIALA",
  "RUPNAGAR",
  "S.A.S NAGAR",
  "SANGRUR",
  "SBS NAGAR",
  "SRI MUKATSAR SAHIB",
  "TARN TARAN"
];

window.ITI_TRADES = [
  { code: "COPA", name: "Computer Operator & Programming Assistant (COPA)", sector: "IT & Computing", duration: "1 Year" },
  { code: "ELEC", name: "Electrician", sector: "Electrical & Power", duration: "2 Years" },
  { code: "FITT", name: "Fitter", sector: "Mechanical", duration: "2 Years" },
  { code: "WELD", name: "Welder", sector: "Mechanical", duration: "1 Year" },
  { code: "TURN", name: "Turner", sector: "Mechanical", duration: "2 Years" },
  { code: "MACH", name: "Machinist", sector: "Mechanical", duration: "2 Years" },
  { code: "MMV", name: "Mechanic Motor Vehicle (MMV)", sector: "Automobile", duration: "2 Years" },
  { code: "DIES", name: "Mechanic Diesel", sector: "Automobile", duration: "1 Year" },
  { code: "ELME", name: "Electronics Mechanic", sector: "Electronics & IT", duration: "2 Years" },
  { code: "ICTSM", name: "Information & Communication Tech. System Maint.", sector: "IT & Computing", duration: "2 Years" },
  { code: "RAC", name: "Refrigeration & Air Conditioning Technician", sector: "Mechanical", duration: "2 Years" },
  { code: "DRCV", name: "Draughtsman (Civil)", sector: "Construction", duration: "2 Years" },
  { code: "DRMC", name: "Draughtsman (Mechanical)", sector: "Mechanical", duration: "2 Years" },
  { code: "PLUM", name: "Plumber", sector: "Construction", duration: "1 Year" },
  { code: "WIRE", name: "Wireman", sector: "Electrical & Power", duration: "2 Years" },
  { code: "SEWG", name: "Sewing Technology", sector: "Apparel & Textile", duration: "1 Year" },
  { code: "DRES", name: "Dress Making", sector: "Apparel & Textile", duration: "1 Year" },
  { code: "COSM", name: "Basic Cosmetology", sector: "Beauty & Wellness", duration: "1 Year" },
  { code: "STEN", name: "Stenographer & Secretarial Assistant (English)", sector: "Office & Admin", duration: "1 Year" },
  { code: "STPB", name: "Stenographer & Secretarial Assistant (Punjabi)", sector: "Office & Admin", duration: "1 Year" },
  { code: "SOLR", name: "Solar Technician (Electrical)", sector: "Green Energy", duration: "1 Year" },
  { code: "CARP", name: "Carpenter", sector: "Construction", duration: "1 Year" }
];

// Format: [itiCode, district, itiName, itiType] — Default listed ITIs provided by Punjab ITI team
window.RAW_PUNJAB_ITIS = [
  ["", "RUPNAGAR", "Govt. ITI (W) Morinda", "Govt. ITI (Women)"],
  ["", "RUPNAGAR", "Govt. ITI Rupnagar", "Govt. ITI"],
  ["", "RUPNAGAR", "Govt. ITI (W) Rupnagar", "Govt. ITI (Women)"],
  ["", "RUPNAGAR", "Govt. ITI Anandpur Sahib", "Govt. ITI"],
  ["", "S.A.S NAGAR", "Govt. ITI (W) Kharar", "Govt. ITI (Women)"],
  ["", "S.A.S NAGAR", "Govt. ITI (W) S.B.S", "Govt. ITI (Women)"],
  ["", "S.A.S NAGAR", "Govt. ITI (W) SAS Nagar (Mohali)", "Govt. ITI (Women)"],
  ["", "SBS NAGAR", "Govt. ITI (W) SBS Nagar", "Govt. ITI (Women)"],
  ["", "AMRITSAR", "Govt. Art & Craft Teacher Training Institute Amritsar", "Govt. ITI"],
  ["", "FARIDKOT", "Govt. I.T.I. (W) Jaiton", "Govt. ITI (Women)"],
  ["", "FARIDKOT", "Govt. I.T.I. (W) Kotakpura", "Govt. ITI (Women)"],
  ["", "FATEHGARH SAHIB", "Govt. I.T.I. (W) Sirhind at Jalbehra", "Govt. ITI (Women)"],
  ["", "GURDASPUR", "Govt. I.T.I. (W) Gurdaspur", "Govt. ITI (Women)"],
  ["", "LUDHIANA", "Govt. I.T.I. (W) Khanna Bullepur", "Govt. ITI (Women)"],
  ["", "LUDHIANA", "Govt. I.T.I. (W) Samrala", "Govt. ITI (Women)"]
];

window.DEFAULT_PUNJAB_ITIS = window.RAW_PUNJAB_ITIS.map((r, idx) => ({
  id: idx + 1,
  district: r[1],
  itiName: r[2],
  itiType: r[3]
}));

window.ITI_MASTER_DATA = window.DEFAULT_PUNJAB_ITIS.map(x => ({ ...x }));
