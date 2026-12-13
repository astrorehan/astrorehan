import { competitions } from "./competitions.js";

export const PROJECTS = [
  ...competitions,
  {
    slug: "petasurya",
    name: "PetaSurya",
    demo: "Solar mapping",
    cover: "/assets/projects/petasurya-card.webp",
    icon: "/assets/projects/petasurya-mascot.webp",
    summary: "Pick a rooftop in Indonesia to estimate solar energy production and savings.",
    facts: [["Focus", "Geospatial AI and solar physics"], ["Status", "Open source"]],
    links: [
      { label: "Visit live site", href: "https://peta-surya.vercel.app", kind: "live", primary: true },
      { label: "View source", href: "https://github.com/astrorehan/PetaSurya", kind: "github" },
    ],
    lead: {
      src: "/assets/projects/petasurya-analysis.png",
      alt: "PetaSurya result page for a minimarket roof in Kota Bengkulu",
      caption: "The map shows the roof outline and the estimates for that building.",
      ratio: "16 / 10",
    },
    about: [
      "PetaSurya estimates how much solar power a roof could produce. It uses 120,975 building outlines in Kota Bengkulu and loads local OpenStreetMap data for other areas in Indonesia.",
      "Homeowners and city planners can check the usable roof area on the map. Each estimate links to its formula and data source.",
    ],
    numbers: [
      ["120,975", "OpenStreetMap building footprints mapped"],
      ["14.3 kWp", "Capacity of one 245 m² minimarket roof"],
      ["Rp 12.1M", "What that roof would save each year"],
      ["17.1 years", "Payback time for the same roof"],
    ],
    steps: [
      ["Footprints", "Building outlines come from OpenStreetMap, so every roof has a real, citable source."],
      ["Roof segmentation", "MobileSAM, running in ONNX, masks the usable roof on Esri World Imagery and removes objects such as water tanks."],
      ["Solar physics", "The Hay-Davies transposition model and the NOCT cell-temperature model turn local sunlight into monthly energy."],
      ["Economics", "PLN tariffs under Permen ESDM 7/2024 give yearly savings, payback time and avoided CO₂."],
    ],
    lab: "solar",
    shots: [
      { src: "/assets/projects/petasurya-map.png", alt: "Map of Kota Bengkulu with three outlined buildings", caption: "Pick a building. Each amber outline is a real OpenStreetMap footprint." },
      { src: "/assets/projects/petasurya-city.png", alt: "City mode with district boundaries in Kota Bengkulu", caption: "City mode groups roofs by district." },
    ],
    stack: ["Next.js", "React", "TypeScript", "MapLibre GL", "FastAPI", "Python", "ONNX Runtime", "MobileSAM", "OpenStreetMap"],
  },
  {
    slug: "prakira",
    name: "PRAKIRA",
    demo: "Public health",
    cover: "/assets/projects/prakira-card.webp",
    competition: "ANFORCOM 2026",
    track: "DSDC",
    award: { place: "3rd place", event: "ANFORCOM" },
    icon: "/assets/projects/prakira-icon.svg",
    summary: "Forecast disease risk in Semarang’s 16 districts up to four weeks in advance.",
    links: [
      { label: "Visit live site", href: "https://ai-prakira.vercel.app", kind: "live", primary: true },
      { label: "View source", href: "https://github.com/astrorehan/prakira", kind: "github" },
    ],
    lead: {
      src: "/assets/projects/prakira-hero.png",
      alt: "PRAKIRA public page asking whether your area is safe next month",
      caption: "The public page answers one question: is my area safe next month?",
      ratio: "16 / 10",
    },
    about: [
      "Dengue, respiratory infections and leptospirosis follow the weather, but with a delay. PRAKIRA learns that delay from 60 months of surveillance and climate records, then forecasts risk for each of Semarang's 16 kecamatan two to four weeks before cases rise.",
      "It has two faces. Residents get a public page, with no login, that tells them whether their area is safe next month. Health officers at Dinas Kesehatan and the Puskesmas get a console that ranks districts, shows what drives each risk and suggests the next action, such as focused fogging within 200 metres.",
    ],
    numbers: [
      ["16", "Kecamatan forecast across Kota Semarang"],
      ["60 months", "Of case and climate history behind the models"],
      ["2–4 weeks", "Of warning before cases rise"],
    ],
    steps: [
      ["Climate lag", "Rainfall, temperature and humidity are lined up with case counts at several time lags."],
      ["Forecast", "XGBoost models, served through FastAPI, score every district for each disease."],
      ["Rules", "An Express service turns scores into alert levels and recommended actions."],
      ["Dispatch", "The console ranks districts and drafts bulletins for Puskesmas teams."],
    ],
    lab: "disease",
    shots: [
      { src: "/assets/projects/prakira-console.png", alt: "Officer console with a risk map of Semarang", caption: "The officer console ranks districts and suggests what to do first." },
      { src: "/assets/projects/prakira-risk.png", alt: "District result with risk scores by disease", caption: "A district result: risk by disease, expected cases and what residents can do." },
    ],
    stack: ["Next.js 15", "TypeScript", "Express", "FastAPI", "Python", "XGBoost", "PostgreSQL", "Supabase", "Leaflet"],
  },
  {
    slug: "panencerdas",
    name: "PanenCerdas",
    demo: "Agriculture",
    cover: "/assets/projects/panencerdas-card.webp",
    competition: "UNITY #14 · UNY 2026",
    track: "Software Development",
    award: { place: "1st place", event: "UNITY #14" },
    icon: "/assets/projects/panencerdas-icon.svg",
    summary: "Satellite images and weather data help farmers predict harvest dates and yields.",
    links: [
      { label: "Visit live site", href: "https://panen-cerdas.vercel.app/tentang", kind: "live", primary: true },
    ],
    lead: {
      src: "/assets/projects/panencerdas-dashboard.png",
      alt: "PanenCerdas government dashboard for rice in DI Yogyakarta",
      caption: "The government dashboard for rice in DI Yogyakarta: production, yield, vegetation and food balance.",
      ratio: "16 / 10",
    },
    about: [
      "Indonesia often learns about a harvest surplus or shortfall months after it happens, from figures collected by hand. PanenCerdas, “smart harvest”, estimates the harvest before it happens, using satellite imagery that is already free.",
      "Farmers describe a plot and get a predicted harvest date, yield per hectare and suggested actions. Agencies get a regional dashboard that covers 514 regencies and cities, nine staple crops and the food balance of each area.",
    ],
    numbers: [
      ["514", "Regencies and cities covered"],
      ["9", "Staple crops, from rice to shallots"],
      ["250 m", "Size of one MODIS satellite pixel"],
      ["10", "Farmer reports between automatic retrains"],
    ],
    steps: [
      ["Vegetation", "MODIS MOD13Q1 NDVI at 250 m, through NASA AppEEARS, tracks how green each area is."],
      ["Weather", "NASA POWER adds daily rainfall, temperature and solar radiation."],
      ["Models", "Three RandomForest models predict harvest timing, yield and production."],
      ["Feedback", "Every ten harvest reports from farmers trigger a retrain."],
    ],
    lab: "harvest",
    shots: [
      { src: "/assets/projects/panencerdas-prediksi.png", alt: "Farmer prediction form with nine crop choices", caption: "Farmers pick one of nine crops and describe the plot." },
      { src: "/assets/projects/panencerdas-hero.png", alt: "PanenCerdas manifesto page", caption: "Why it exists: three gaps in how food data is collected." },
    ],
    stack: ["Next.js 14", "TypeScript", "FastAPI", "Python", "scikit-learn", "Supabase", "NASA POWER", "MODIS"],
  },
  {
    slug: "figlo",
    name: "Figlo",
    demo: "Design tools",
    icon: "/assets/projects/figlo-icon.svg",
    summary: "Moves Figma frames into Roblox Studio as editable UI, with behavior written into layer names.",
    facts: [["Version", "0.1.0 alpha"], ["Status", "Alpha"]],
    links: [
      { label: "Download the alpha", href: "https://github.com/astrorehan/figlo/releases", kind: "live", primary: true },
      { label: "View source", href: "https://github.com/astrorehan/figlo", kind: "github" },
    ],
    lead: {
      src: "/assets/projects/figlo-studio-preview.png",
      alt: "Figlo preview of a shop screen with a yellow buy button",
      caption: "The tag guide previews a shop screen, hover and press included, before it is exported.",
      ratio: "1080 / 760",
    },
    about: [
      "Designing game UI in Figma is pleasant. Rebuilding it by hand in Roblox Studio is not. Figlo moves a frame across in one step and keeps it editable: text stays as TextLabels, shapes become native Frames with UICorner and UIStroke, and complex images are uploaded for you.",
      "Behavior comes from layer names. Add a tag such as _button, _float or _goto to a layer in Figma, and Figlo's Luau runtime makes it react in the game. Everything passes through a relay on your own machine, so designs are never sent anywhere else.",
    ],
    steps: [
      ["Export", "The Figma plugin reads the frame and its layer tree."],
      ["Relay", "A local Bun server hands the frame to Studio."],
      ["Build", "The Studio plugin rebuilds the hierarchy under StarterGui as native objects."],
      ["Run", "Luau scripts read the tags and add hover, press, motion and navigation."],
    ],
    tags: ["_button", "_smooth", "_when", "_nodim", "_goto", "_show", "_hide", "_switch", "_spin", "_rays", "_pulse", "_float", "_sway", "_wobble", "_blink", "_wiggle", "_jitter", "_halo", "_tide", "_drift", "_lift", "_tip", "_pull", "_sheen"],
    shots: [
      { src: "/assets/projects/figlo-figma-canvas.jpg", alt: "A game inventory frame open in Figma", caption: "The source frame in Figma, with tagged layers." },
      { src: "/assets/projects/figlo-tag-guide.png", alt: "Figlo plugin panel listing layer tags", caption: "The plugin's tag guide, with a live preview of each effect.", fit: "contain" },
    ],
    stack: ["TypeScript", "Luau", "Bun", "Figma Plugin API", "Roblox Studio"],
  },
  {
    slug: "agent-council",
    name: "agent-council",
    demo: "AI agents",
    cover: "/assets/projects/council-card.webp",
    icon: "/assets/projects/agent-council-icon.svg",
    summary: "Four AI roles debate a decision and propose a test that could prove it wrong.",
    facts: [["Type", "Agent Skill"], ["Status", "Open source"]],
    links: [{ label: "View source", href: "https://github.com/astrorehan/agent-council", kind: "github", primary: true }],
    lead: {
      src: "/assets/projects/agent-council-banner.png",
      alt: "Four neon figures around a table above the name agent-council",
      caption: "Believer, Skeptic, Investor and Judge.",
      ratio: "3 / 1",
    },
    about: [
      "Ask one model for advice and it tends to agree with you. agent-council splits the question across four roles: the Believer argues for it, the Skeptic against it, the Investor weighs the cost, and the Judge rules.",
      "The first round runs blind, so no role can echo another. In the second round each role quotes the others word for word before answering. Every claim is tagged as fact, assumption or speculation, so a guess cannot outrank evidence. The ruling states a confidence level, what must be true, and the cheapest test that would prove it wrong.",
    ],
    numbers: [
      ["4", "Roles, each with its own job"],
      ["2", "Rounds, the first one blind"],
      ["45+", "Agent clients that can run it"],
      ["1", "File to install, with no dependencies"],
    ],
    steps: [
      ["Intake", "The council reads the question and the context around it."],
      ["Blind round", "Believer, Skeptic and Investor argue without seeing each other."],
      ["Rebuttal", "Each role answers the others, quoting them exactly."],
      ["Ruling", "The Judge rules, sets a confidence level and names the cheapest test that could falsify it."],
    ],
    lab: "council",
    shots: [
      { src: "/assets/projects/agent-council-diagram.svg", alt: "agent-council card with the four roles", caption: "When the council rules on itself, its confidence is capped at 50%.", fit: "contain" },
    ],
    stack: ["Agent Skills (SKILL.md)", "Claude Code", "Codex CLI", "Gemini CLI"],
  },
].map(project => ({
  ...project,
  cover: project.cover ?? project.lead.src,
  facts: [
    ["Year", "2026"],
    ...(project.competition ? [["Competition", project.competition]] : []),
    ...(project.track ? [["Track", project.track]] : []),
    ...(project.award ? [["Result", project.award.place]] : []),
    ...(project.facts ?? []),
  ],
}));

export const WINNERS = PROJECTS.filter(p => p.award)
  .sort((a, b) => parseInt(a.award.place, 10) - parseInt(b.award.place, 10));
