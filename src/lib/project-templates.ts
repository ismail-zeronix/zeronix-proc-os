/**
 * The project types a company starts with, each with its BOQ sections and checklist. Copied into the company's own
 * tables once (lib/industry-apply.ts addProjectTypes), where it can change or delete them. Pure data.
 */
export type ChecklistGroup = "survey" | "work" | "handover";

export interface ProjectTypeTemplate {
  key: string;
  label: string;
  /** The headings a new BOQ starts with. */
  sections: string[];
  /** [group, title, days after the project was opened (survey) or started (work, handover), must be done] */
  tasks: [ChecklistGroup, string, number, boolean][];
}

export type ProjectSet = "general" | "it";

const GENERAL: ProjectTypeTemplate[] = [
  {
    key: "supply_install",
    label: "Supply and installation",
    sections: ["Materials", "Installation", "Testing & handover"],
    tasks: [
      ["survey", "Site visit and measurements", 1, false],
      ["survey", "BOQ and proposal sent to the customer", 3, false],
      ["work", "Order materials", 0, false],
      ["work", "Delivery to site", 3, false],
      ["work", "Installation", 5, false],
      ["handover", "Final check with the customer", 7, true],
      ["handover", "Handover and customer sign-off", 8, true],
    ],
  },
  {
    key: "fitout",
    label: "Fit-out and contracting",
    sections: ["Preliminaries", "Materials", "Labour", "Subcontract work"],
    tasks: [
      ["survey", "Site visit and measurements", 1, false],
      ["survey", "Drawings received or approved", 4, false],
      ["survey", "BOQ and proposal sent to the customer", 6, false],
      ["work", "Permits and site access", 0, false],
      ["work", "Order materials", 1, false],
      ["work", "Work on site", 5, false],
      ["work", "Snag list done", 20, true],
      ["handover", "Final inspection with the customer", 21, true],
      ["handover", "Handover and customer sign-off", 22, true],
    ],
  },
  {
    key: "maintenance",
    label: "Maintenance contract",
    sections: ["Planned visits", "Call-outs", "Spare parts"],
    tasks: [
      ["survey", "First inspection and asset list", 2, false],
      ["survey", "Proposal sent to the customer", 4, false],
      ["work", "Visit plan agreed with the customer", 2, true],
      ["work", "First planned visit", 7, false],
      ["handover", "Service report signed", 8, true],
    ],
  },
  {
    key: "other",
    label: "Other",
    sections: ["Materials", "Installation", "Services"],
    tasks: [
      ["survey", "Site survey", 1, false],
      ["survey", "BOQ and proposal sent to the customer", 3, false],
      ["work", "Order materials", 0, false],
      ["work", "Installation", 3, false],
      ["handover", "Testing", 5, true],
      ["handover", "Handover and customer sign-off", 6, true],
    ],
  },
];

const IT: ProjectTypeTemplate[] = [
  {
    key: "cctv",
    label: "CCTV",
    sections: ["Cameras & recording", "Cabling & accessories", "Installation", "Testing & commissioning"],
    tasks: [
      ["survey", "Site survey: camera positions, cable routes, NVR location", 1, false],
      ["survey", "Camera layout drawing", 3, false],
      ["survey", "BOQ and proposal sent to the customer", 4, false],
      ["work", "Order materials", 0, false],
      ["work", "Cable laying and containment", 2, false],
      ["work", "Mount cameras", 4, false],
      ["work", "Install and configure the NVR", 5, false],
      ["work", "Set camera angles and focus with the customer", 6, true],
      ["work", "Set up remote and mobile viewing", 6, false],
      ["handover", "Customer training on viewing and playback", 7, true],
      ["handover", "As-built drawing and camera list", 8, true],
      ["handover", "Handover and customer sign-off", 8, true],
    ],
  },
  {
    key: "networking",
    label: "Networking & cabling",
    sections: ["Network equipment", "Structured cabling", "Installation", "Testing & certification"],
    tasks: [
      ["survey", "Site survey: number of points, rack location, cable routes", 1, false],
      ["survey", "Rack and cable route plan", 3, false],
      ["survey", "BOQ and proposal sent to the customer", 4, false],
      ["work", "Order materials", 0, false],
      ["work", "Containment and cable pulling", 2, false],
      ["work", "Terminate points and patch panels", 5, false],
      ["work", "Rack dressing and labelling", 6, true],
      ["work", "Configure switches, firewall and Wi-Fi", 7, false],
      ["handover", "Cable test / certification report", 8, true],
      ["handover", "Network diagram and IP list", 9, true],
      ["handover", "Handover and customer sign-off", 9, true],
    ],
  },
  {
    key: "server_room",
    label: "Server room",
    sections: ["Racks & power", "Network & servers", "Cooling & environment", "Installation & commissioning"],
    tasks: [
      ["survey", "Site survey: space, power, cooling, access", 1, false],
      ["survey", "Room layout and rack elevation", 3, false],
      ["survey", "BOQ and proposal sent to the customer", 5, false],
      ["work", "Order materials", 0, false],
      ["work", "Install racks, PDUs and UPS", 3, false],
      ["work", "Coordinate cooling / AC work", 4, false],
      ["work", "Install servers and network equipment", 6, false],
      ["work", "Cable management and labelling", 7, true],
      ["handover", "Power failover and UPS test", 8, true],
      ["handover", "Documentation: rack layout, IPs, passwords", 9, true],
      ["handover", "Handover and customer sign-off", 9, true],
    ],
  },
  {
    key: "access_control",
    label: "Access control",
    sections: ["Controllers & readers", "Locks & accessories", "Cabling", "Installation & programming"],
    tasks: [
      ["survey", "Site survey and door schedule", 1, false],
      ["survey", "Check door hardware and lock types", 2, false],
      ["survey", "BOQ and proposal sent to the customer", 4, false],
      ["work", "Order materials", 0, false],
      ["work", "Cabling to doors and controllers", 2, false],
      ["work", "Install readers, locks and controllers", 4, false],
      ["work", "Programming and user enrolment", 6, false],
      ["handover", "Test every door", 7, true],
      ["handover", "Fire alarm release test", 7, true],
      ["handover", "Admin training", 8, true],
      ["handover", "Handover and customer sign-off", 8, true],
    ],
  },
  {
    key: "av",
    label: "AV & meeting rooms",
    sections: ["Display & audio", "Conferencing", "Cabling & accessories", "Installation & programming"],
    tasks: [
      ["survey", "Room survey and requirements", 1, false],
      ["survey", "System design and equipment list", 3, false],
      ["survey", "BOQ and proposal sent to the customer", 4, false],
      ["work", "Order materials", 0, false],
      ["work", "Cabling and mounting", 3, false],
      ["work", "Install displays and audio", 5, false],
      ["work", "Set up conferencing and program controls", 6, false],
      ["handover", "Test calls and presets with the customer", 7, true],
      ["handover", "User training", 7, true],
      ["handover", "Handover and customer sign-off", 8, true],
    ],
  },
  {
    key: "it_fitout",
    label: "Office IT setup",
    sections: ["Hardware", "Network", "Software & licences", "Installation & setup"],
    tasks: [
      ["survey", "Requirements and user list", 1, false],
      ["survey", "Site visit", 2, false],
      ["survey", "BOQ and proposal sent to the customer", 4, false],
      ["work", "Order hardware and licences", 0, false],
      ["work", "Network and internet setup", 3, false],
      ["work", "Set up PCs and laptops", 5, false],
      ["work", "Email, accounts and shared drives", 6, false],
      ["work", "Printers and scanners", 6, false],
      ["handover", "User test and training", 7, true],
      ["handover", "Asset list and passwords handed over", 8, true],
      ["handover", "Handover and customer sign-off", 8, true],
    ],
  },
  {
    key: "software",
    label: "Software & websites",
    sections: ["Design", "Development", "Hosting & licences", "Training & support"],
    tasks: [
      ["survey", "Requirements meeting", 1, false],
      ["survey", "Scope, sitemap or specification", 4, false],
      ["survey", "Proposal sent to the customer", 6, false],
      ["work", "Design approved by the customer", 7, true],
      ["work", "Development", 21, false],
      ["work", "Content entry", 25, false],
      ["work", "Testing", 28, true],
      ["handover", "Go-live", 30, true],
      ["handover", "Training and documentation", 31, false],
      ["handover", "Handover and customer sign-off", 32, true],
    ],
  },
];

/** "it" = the IT types first, then the general ones. */
export const projectTemplates = (set: ProjectSet): ProjectTypeTemplate[] => (set === "it" ? [...IT, ...GENERAL] : GENERAL);
