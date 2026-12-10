// Source-level facts used when the crawler's own extraction is incomplete.
//
// Only sources that the curated catalogue (data/manual-curation.json) does not
// already cover belong here: curated entries are verified by hand and win.
// `cycle` dates are estimates from previous rounds and are always shown as
// estimated ("~") on the dashboard.

const SOURCE_SCHOLARSHIP_ENRICHMENTS = {
  "australia-awards": {
    "title": "Australia Awards Scholarships",
    "institution": "Australian Government (DFAT)",
    "degreeLevel": "Master's & PhD",
    "benefits": "Fully funded: full tuition, return air travel, establishment allowance, Contribution to Living Expenses (CLE), Overseas Student Health Cover (OSHC), introductory academic programme, and supplementary academic support.",
    "eligibility": "Open to citizens of participating partner countries in Asia, the Pacific, Africa, and the Middle East. Iraqi applicants are not currently on the DFAT list — check the latest partner country list before applying.",
    "summary": "Australia Awards Scholarships are long-term development awards from the Australian Government providing fully funded Master's or PhD study at Australian institutions for applicants from partner countries.",
    "criteria": [
      "Must be a citizen of a participating partner country on the DFAT list.",
      "Must commit to returning home for at least two years after the scholarship.",
      "Strong academic record and a demonstrated link between study plans and development needs."
    ],
    "cycle": {
      "opens": "02-01",
      "closes": "04-30"
    }
  },
  "msca": {
    "title": "Marie Skłodowska-Curie Actions Doctoral Networks",
    "institution": "European Commission",
    "degreeLevel": "PhD",
    "benefits": "Salaried PhD position (not a stipend): monthly living allowance, mobility allowance, and family allowance if applicable. Research and training costs are covered by the host institution.",
    "eligibility": "Open to researchers of any nationality who have not lived in the host country for more than 12 months in the past three years. Must hold a degree granting access to doctoral studies.",
    "summary": "MSCA Doctoral Networks fund fully paid PhD positions across consortia of European universities and companies. Researchers of any nationality, including Iraqi applicants, can apply directly to individual calls published on EURAXESS.",
    "criteria": [
      "Open to researchers of any nationality.",
      "Must satisfy the MSCA mobility rule (not lived in the host country for more than 12 months in the past 3 years).",
      "A Master's or equivalent degree giving access to doctoral study is required."
    ],
    "rolling": true
  },
  "epfl-edoc": {
    "title": "EPFL Doctoral Programme",
    "institution": "EPFL — École Polytechnique Fédérale de Lausanne",
    "degreeLevel": "PhD",
    "benefits": "Every admitted doctoral candidate is employed as a salaried research or teaching assistant, with a salary that covers living costs in Switzerland.",
    "eligibility": "Open to applicants of any nationality with an excellent Master's degree in a relevant field. Applicants apply through individual doctoral programmes, each with its own admission committee.",
    "summary": "EPFL's doctoral school offers fully funded, salaried PhD positions across engineering, science, architecture, management, and humanities. All admitted candidates receive a full employment contract with the school.",
    "cycle": {
      "opens": "08-01",
      "closes": "04-30"
    }
  },
  "eth-zurich-phd": {
    "title": "ETH Zurich Doctoral Studies",
    "institution": "ETH Zurich",
    "degreeLevel": "PhD",
    "benefits": "Doctoral candidates are employed as research or teaching assistants with a salary that covers living costs in Zurich. Semester fees are small compared with the salary.",
    "eligibility": "Open to applicants of any nationality with an outstanding Master's degree in a relevant discipline. Admission is handled by the individual research groups and doctoral programmes.",
    "summary": "ETH Zurich offers salaried doctoral positions across 16 departments and dozens of doctoral programmes. International applicants are welcome and all doctoral candidates receive an employment contract.",
    "cycle": {
      "opens": "09-01",
      "closes": "12-15"
    }
  },
  "mpi-imprs": {
    "title": "Max Planck International PhD Programs (IMPRS)",
    "institution": "Max Planck Society",
    "degreeLevel": "PhD",
    "benefits": "A PhD contract or stipend, research funding and travel support. Most IMPRS programmes charge no tuition fees.",
    "eligibility": "Open to outstanding international applicants with an excellent Master's degree (or equivalent) in a relevant discipline. Application language is typically English.",
    "summary": "The International Max Planck Research Schools (IMPRS) offer structured, fully funded PhD programmes at Max Planck Institutes across Germany, covering natural sciences, humanities, and social sciences.",
    "criteria": [
      "Open to international applicants of any nationality.",
      "An excellent Master's degree in a relevant discipline is required.",
      "Strong research motivation and relevant research experience are expected."
    ],
    "cycle": {
      "opens": "10-01",
      "closes": "02-15"
    }
  },
  "bristol-phd": {
    "title": "Bristol University Postgraduate Research Scholarships",
    "institution": "University of Bristol",
    "degreeLevel": "PhD",
    "benefits": "Full tuition fee waiver and a living stipend at the UKRI rate for up to three and a half years of full-time doctoral study.",
    "eligibility": "Open to candidates of any nationality applying for a full-time PhD at the University of Bristol.",
    "summary": "Bristol Postgraduate Research Scholarships offer competitive fully-funded PhD positions across all departments to outstanding applicants worldwide.",
    "cycle": {
      "opens": "11-01",
      "closes": "02-28"
    }
  },
  "ntu-phd": {
    "title": "NTU Research Scholarship",
    "institution": "Nanyang Technological University",
    "degreeLevel": "PhD",
    "benefits": "Tuition fee subsidy and a monthly stipend for the duration of doctoral study, with additional allowances for research and conferences.",
    "eligibility": "Open to applicants from any country with an outstanding academic record. Selection is based on research potential and academic excellence.",
    "summary": "NTU Research Scholarships fund outstanding PhD candidates from around the world, covering full tuition and providing a monthly living stipend at one of Asia's top-ranked universities.",
    "cycle": {
      "opens": "08-01",
      "closes": "11-30"
    }
  }
};

// Fallback degree level for sources whose pages rarely say it explicitly.
const DEFAULT_DEGREE_LEVEL_BY_SOURCE_ID = {
  "chevening": "Master's",
  "commonwealth": "Master's",
  "gates-cambridge": "Master's & PhD",
  "clarendon": "Master's & PhD",
  "daad": "Master's",
  "fulbright": "Master's & PhD",
  "knight-hennessy": "Master's & PhD",
  "swedish-institute": "Master's",
  "stipendium-hungaricum": "Master's & PhD",
  "turkiye-scholarships": "Master's & PhD",
  "schwarzman-scholars": "Master's",
  "swiss-government-excellence": "PhD",
  "gks": "Master's & PhD",
  "mccall-macbain": "Master's",
  "yenching-academy": "Master's",
  "goi-ies": "Master's & PhD",
  "master-mind": "Master's",
  "hbku": "Master's & PhD",
  "kaust": "Master's & PhD",
  "rhodes": "Master's & PhD",
  "vanier": "PhD",
  "csc": "Master's & PhD",
  "australia-awards": "Master's & PhD",
  "msca": "PhD",
  "epfl-edoc": "PhD",
  "eth-zurich-phd": "PhD",
  "mpi-imprs": "PhD",
  "findaphd": "PhD",
  "euraxess": "PhD",
  "nature-careers": "PhD",
  "scholarshipdb": "PhD",
  "erasmus-mundus": "Master's",
  "sydney": "Master's & PhD",
  "khalifa": "Master's & PhD",
  "qatar-university": "Master's & PhD",
  "imperial-phd": "PhD",
  "ucl-phd": "Master's & PhD",
  "manchester-phd": "PhD",
  "edinburgh-phd": "PhD",
  "bristol-phd": "PhD",
  "warwick-phd": "PhD",
  "durham-phd": "PhD",
  "kcl-phd": "Master's & PhD",
  "mit-graduate": "Master's & PhD",
  "yale-graduate": "PhD",
  "princeton-graduate": "PhD",
  "columbia-graduate": "PhD",
  "cornell-graduate": "PhD",
  "cmu-graduate": "PhD",
  "toronto-graduate": "Master's & PhD",
  "ubc-graduate": "PhD",
  "leiden-phd": "Master's & PhD",
  "ku-leuven-phd": "PhD",
  "delft-phd": "PhD",
  "copenhagen-phd": "PhD",
  "oslo-phd": "PhD",
  "tum-phd": "PhD",
  "heidelberg-phd": "PhD",
  "anu-scholarships": "Master's & PhD",
  "monash-scholarships": "PhD",
  "nus-phd": "Master's & PhD",
  "ntu-phd": "PhD",
  "kaist-phd": "Master's & PhD",
  "jobs-ac-uk": "PhD",
  "phdportal": "PhD",
  "academic-positions": "PhD",
  "phd-scholarships-eu": "PhD",
  "findpostdoc": "PhD",
  "ukri-funding": "PhD",
  "research-professional": "PhD",
  "eiffel-scholarship": "Master's & PhD",
  "mext-scholarship": "Master's & PhD",
  "orange-tulip": "Master's",
  "vlir-uos": "Master's",
  "oead-austria": "Master's & PhD",
  "nawa-poland": "Master's & PhD",
  "taiwan-scholarship": "Master's & PhD",
  "italian-government-scholarship": "Master's & PhD",
  "new-zealand-scholarships": "Master's & PhD",
  "agence-universitaire-francophonie": "Master's & PhD",
  "oxford-graduate": "Master's & PhD",
  "cambridge-trust": "Master's & PhD",
  "lse-phd": "Master's & PhD",
  "glasgow-phd": "Master's & PhD",
  "leeds-phd": "Master's & PhD",
  "sheffield-phd": "Master's & PhD",
  "southampton-phd": "Master's & PhD",
  "nottingham-phd": "Master's & PhD",
  "bath-phd": "Master's & PhD",
  "lund-phd": "Master's & PhD",
  "stockholm-phd": "PhD",
  "groningen-phd": "PhD",
  "ghent-phd": "PhD",
  "wageningen-phd": "PhD",
  "tu-eindhoven-phd": "PhD",
  "kth-phd": "PhD",
  "postech-phd": "Master's & PhD",
  "hku-phd": "PhD",
  "hkust-phd": "PhD",
  "hkpfs": "PhD",
  "unsw-scholarships": "PhD",
  "melbourne-scholarships": "Master's & PhD",
  "uq-scholarships": "PhD",
  "scholarship-positions": "Master's & PhD",
  "opportunitydesk": "Master's & PhD",
  "academic-transfer": "PhD",
  "inomics-phd": "PhD"
};

module.exports = { SOURCE_SCHOLARSHIP_ENRICHMENTS, DEFAULT_DEGREE_LEVEL_BY_SOURCE_ID };
