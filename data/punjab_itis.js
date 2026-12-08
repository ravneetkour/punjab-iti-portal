/**
 * Punjab ITI Directory & NCVT/SCVT Trades Master Data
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

// Format: [itiCode, district, itiName, itiType]
window.RAW_PUNJAB_ITIS = [
  // AMRITSAR
  ["GR03000001", "AMRITSAR", "Govt. ITI Ranjit Avenue, Amritsar", "Govt. ITI"],
  ["GR03000002", "AMRITSAR", "Govt. ITI (Women) Amritsar", "Govt. ITI (Women)"],
  ["GR03000003", "AMRITSAR", "Govt. ITI Ajnala", "Govt. ITI"],
  ["GR03000004", "AMRITSAR", "Govt. ITI Baba Bakala", "Govt. ITI"],
  ["PR03000101", "AMRITSAR", "Khalsa Private ITI, Amritsar", "Private ITI"],

  // BARNALA
  ["GR03000010", "BARNALA", "Govt. ITI Barnala", "Govt. ITI"],
  ["GR03000011", "BARNALA", "Govt. ITI (Women) Barnala", "Govt. ITI (Women)"],
  ["GR03000012", "BARNALA", "Govt. ITI Tapa", "Govt. ITI"],
  ["PR03000105", "BARNALA", "Baba Gandha Singh Private ITI, Barnala", "Private ITI"],

  // BATHINDA
  ["GR03000020", "BATHINDA", "Govt. ITI Bathinda", "Govt. ITI"],
  ["GR03000021", "BATHINDA", "Govt. ITI (Women) Bathinda", "Govt. ITI (Women)"],
  ["GR03000022", "BATHINDA", "Govt. ITI Rampura Phul", "Govt. ITI"],
  ["GR03000023", "BATHINDA", "Govt. ITI Talwandi Sabo", "Govt. ITI"],
  ["PR03000110", "BATHINDA", "Malwa Private ITI, Bathinda", "Private ITI"],

  // FARIDKOT
  ["GR03000030", "FARIDKOT", "Govt. ITI Faridkot", "Govt. ITI"],
  ["GR03000031", "FARIDKOT", "Govt. ITI (Women) Faridkot", "Govt. ITI (Women)"],
  ["GR03000032", "FARIDKOT", "Govt. ITI Kotkapura", "Govt. ITI"],
  ["GR03000033", "FARIDKOT", "Govt. ITI Jaitu", "Govt. ITI"],

  // FATEHGARH SAHIB
  ["GR03000040", "FATEHGARH SAHIB", "Govt. ITI Bassi Pathana", "Govt. ITI"],
  ["GR03000041", "FATEHGARH SAHIB", "Govt. ITI (Women) Sirhind", "Govt. ITI (Women)"],
  ["GR03000042", "FATEHGARH SAHIB", "Govt. ITI Mandi Gobindgarh", "Govt. ITI"],
  ["PR03000115", "FATEHGARH SAHIB", "Desh Bhagat Private ITI, Amloh", "Private ITI"],

  // FAZILKA
  ["GR03000050", "FAZILKA", "Govt. ITI Fazilka", "Govt. ITI"],
  ["GR03000051", "FAZILKA", "Govt. ITI Abohar", "Govt. ITI"],
  ["GR03000052", "FAZILKA", "Govt. ITI Jalalabad", "Govt. ITI"],
  ["GR03000053", "FAZILKA", "Govt. ITI (Women) Abohar", "Govt. ITI (Women)"],

  // FEROZEPUR
  ["GR03000060", "FEROZEPUR", "Govt. ITI Ferozepur", "Govt. ITI"],
  ["GR03000061", "FEROZEPUR", "Govt. ITI (Women) Ferozepur", "Govt. ITI (Women)"],
  ["GR03000062", "FEROZEPUR", "Govt. ITI Zira", "Govt. ITI"],
  ["GR03000063", "FEROZEPUR", "Govt. ITI Guru Har Sahai", "Govt. ITI"],

  // GURDASPUR
  ["GR03000070", "GURDASPUR", "Govt. ITI Gurdaspur", "Govt. ITI"],
  ["GR03000071", "GURDASPUR", "Govt. ITI Batala", "Govt. ITI"],
  ["GR03000072", "GURDASPUR", "Govt. ITI (Women) Gurdaspur", "Govt. ITI (Women)"],
  ["GR03000073", "GURDASPUR", "Govt. ITI Kalanaur", "Govt. ITI"],
  ["PR03000120", "GURDASPUR", "Shaheed Bhagat Singh Private ITI, Batala", "Private ITI"],

  // HOSHIARPUR
  ["GR03000080", "HOSHIARPUR", "Govt. ITI Hoshiarpur", "Govt. ITI"],
  ["GR03000081", "HOSHIARPUR", "Govt. ITI (Women) Hoshiarpur", "Govt. ITI (Women)"],
  ["GR03000082", "HOSHIARPUR", "Govt. ITI Talwara", "Govt. ITI"],
  ["GR03000083", "HOSHIARPUR", "Govt. ITI Garhshankar", "Govt. ITI"],
  ["GR03000084", "HOSHIARPUR", "Govt. ITI Dasuya", "Govt. ITI"],

  // JALANDHAR
  ["GR03000090", "JALANDHAR", "Govt. ITI (Boys) Jalandhar", "Govt. ITI"],
  ["GR03000091", "JALANDHAR", "Govt. ITI (Women) Ladowali Road, Jalandhar", "Govt. ITI (Women)"],
  ["GR03000092", "JALANDHAR", "Govt. ITI Nakodar", "Govt. ITI"],
  ["GR03000093", "JALANDHAR", "Govt. ITI Phillaur", "Govt. ITI"],
  ["PR03000125", "JALANDHAR", "Doaba Private ITI, Jalandhar", "Private ITI"],

  // KAPURTHALA
  ["GR03000100", "KAPURTHALA", "Govt. ITI Kapurthala", "Govt. ITI"],
  ["GR03000101", "KAPURTHALA", "Govt. ITI Phagwara", "Govt. ITI"],
  ["GR03000102", "KAPURTHALA", "Govt. ITI (Women) Kapurthala", "Govt. ITI (Women)"],
  ["GR03000103", "KAPURTHALA", "Govt. ITI Sultanpur Lodhi", "Govt. ITI"],

  // LUDHIANA
  ["GR03000110", "LUDHIANA", "Govt. ITI Gill Road, Ludhiana", "Govt. ITI"],
  ["GR03000111", "LUDHIANA", "Govt. ITI (Women) Ludhiana", "Govt. ITI (Women)"],
  ["GR03000112", "LUDHIANA", "Govt. ITI Samrala", "Govt. ITI"],
  ["GR03000113", "LUDHIANA", "Govt. ITI Jagraon", "Govt. ITI"],
  ["GR03000114", "LUDHIANA", "Govt. ITI Khanna", "Govt. ITI"],
  ["PR03000130", "LUDHIANA", "Ramgarhia Private ITI, Ludhiana", "Private ITI"],

  // MALERKOTLA
  ["GR03000120", "MALERKOTLA", "Govt. ITI Malerkotla", "Govt. ITI"],
  ["GR03000121", "MALERKOTLA", "Govt. ITI (Women) Malerkotla", "Govt. ITI (Women)"],
  ["GR03000122", "MALERKOTLA", "Govt. ITI Ahmedgarh", "Govt. ITI"],

  // MANSA
  ["GR03000130", "MANSA", "Govt. ITI Mansa", "Govt. ITI"],
  ["GR03000131", "MANSA", "Govt. ITI Budhlada", "Govt. ITI"],
  ["GR03000132", "MANSA", "Govt. ITI Sardulgarh", "Govt. ITI"],
  ["GR03000133", "MANSA", "Govt. ITI (Women) Mansa", "Govt. ITI (Women)"],

  // MOGA
  ["GR03000140", "MOGA", "Govt. ITI Moga", "Govt. ITI"],
  ["GR03000141", "MOGA", "Govt. ITI (Women) Moga", "Govt. ITI (Women)"],
  ["GR03000142", "MOGA", "Govt. ITI Bagha Purana", "Govt. ITI"],
  ["GR03000143", "MOGA", "Govt. ITI Dharamkot", "Govt. ITI"],

  // PATHANKOT
  ["GR03000150", "PATHANKOT", "Govt. ITI Pathankot", "Govt. ITI"],
  ["GR03000151", "PATHANKOT", "Govt. ITI (Women) Pathankot", "Govt. ITI (Women)"],
  ["GR03000152", "PATHANKOT", "Govt. ITI Sujanpur", "Govt. ITI"],
  ["PR03000135", "PATHANKOT", "Aman Bhalla Private ITI, Pathankot", "Private ITI"],

  // PATIALA
  ["GR03000160", "PATIALA", "Govt. ITI Patiala", "Govt. ITI"],
  ["GR03000161", "PATIALA", "Govt. ITI (Women) Patiala", "Govt. ITI (Women)"],
  ["GR03000162", "PATIALA", "Govt. ITI Rajpura", "Govt. ITI"],
  ["GR03000163", "PATIALA", "Govt. ITI Nabha", "Govt. ITI"],
  ["GR03000164", "PATIALA", "Govt. ITI Samana", "Govt. ITI"],

  // RUPNAGAR
  ["GR03000170", "RUPNAGAR", "Govt. ITI Rupnagar", "Govt. ITI"],
  ["GR03000171", "RUPNAGAR", "Govt. ITI (W) Rupnagar", "Govt. ITI (Women)"],
  ["GR03000172", "RUPNAGAR", "Govt. ITI (W) Morinda", "Govt. ITI (Women)"],
  ["GR03000173", "RUPNAGAR", "Govt. ITI Anandpur Sahib", "Govt. ITI"],
  ["GR03000174", "RUPNAGAR", "Govt. ITI Nangal", "Govt. ITI"],

  // S.A.S NAGAR
  ["GR03000180", "S.A.S NAGAR", "Govt. ITI S.A.S. Nagar (Mohali)", "Govt. ITI"],
  ["GR03000181", "S.A.S NAGAR", "Govt. ITI (W) SAS Nagar (Mohali)", "Govt. ITI (Women)"],
  ["GR03000182", "S.A.S NAGAR", "Govt. ITI (W) Kharar", "Govt. ITI (Women)"],
  ["GR03000183", "S.A.S NAGAR", "Govt. ITI (W) S.B.S", "Govt. ITI (Women)"],
  ["GR03000184", "S.A.S NAGAR", "Govt. ITI Kharar", "Govt. ITI"],
  ["GR03000185", "S.A.S NAGAR", "Govt. ITI Dera Bassi", "Govt. ITI"],

  // SANGRUR
  ["GR03000190", "SANGRUR", "Govt. ITI Sunam", "Govt. ITI"],
  ["GR03000191", "SANGRUR", "Govt. ITI Sangrur", "Govt. ITI"],
  ["GR03000192", "SANGRUR", "Govt. ITI (Women) Sangrur", "Govt. ITI (Women)"],
  ["GR03000193", "SANGRUR", "Govt. ITI Dhuri", "Govt. ITI"],
  ["GR03000194", "SANGRUR", "Govt. ITI Lehragaga", "Govt. ITI"],

  // SBS NAGAR
  ["GR03000200", "SBS NAGAR", "Govt. ITI (W) SBS Nagar", "Govt. ITI (Women)"],
  ["GR03000201", "SBS NAGAR", "Govt. ITI Nawanshahr (SBS Nagar)", "Govt. ITI"],
  ["GR03000202", "SBS NAGAR", "Govt. ITI Balachaur", "Govt. ITI"],

  // SRI MUKATSAR SAHIB
  ["GR03000210", "SRI MUKATSAR SAHIB", "Govt. ITI Sri Muktsar Sahib", "Govt. ITI"],
  ["GR03000211", "SRI MUKATSAR SAHIB", "Govt. ITI Malout", "Govt. ITI"],
  ["GR03000212", "SRI MUKATSAR SAHIB", "Govt. ITI Gidderbaha", "Govt. ITI"],
  ["GR03000213", "SRI MUKATSAR SAHIB", "Govt. ITI (Women) Muktsar", "Govt. ITI (Women)"],

  // TARN TARAN
  ["GR03000220", "TARN TARAN", "Govt. ITI Tarn Taran", "Govt. ITI"],
  ["GR03000221", "TARN TARAN", "Govt. ITI Patti", "Govt. ITI"],
  ["GR03000222", "TARN TARAN", "Govt. ITI Khadoor Sahib", "Govt. ITI"],
  ["GR03000223", "TARN TARAN", "Govt. ITI (Women) Tarn Taran", "Govt. ITI (Women)"]
];

window.ITI_MASTER_DATA = window.RAW_PUNJAB_ITIS.map(r => ({
  itiCode: r[0],
  district: r[1],
  itiName: r[2],
  itiType: r[3]
}));
