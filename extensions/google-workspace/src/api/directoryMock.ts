import { environment } from "@raycast/api";
import { DirectoryPerson } from "./directory";

/**
 * Renders fake directory entries (no sign-in, no network) so store screenshots never show real people.
 *
 * To capture a screenshot:
 *   1. Set this to `true` locally. It is only honored in development builds (`environment.isDevelopment`).
 *   2. Run `npm run dev` and open "Search Google Directory" in Raycast.
 *   3. Use Window Capture with "Save to Metadata" checked.
 *   4. Set it back to `false` before committing.
 *
 * An environment variable (`USE_MOCK_DIRECTORY=1 npm run dev`) does not work: `ray develop` does not inline
 * env vars into the bundle, and Raycast runs the extension in its own process, not the shell's.
 */
export const USE_MOCK_DIRECTORY = false;

export const isMockDirectory = () => USE_MOCK_DIRECTORY && environment.isDevelopment;

export const MOCK_DIRECTORY: DirectoryPerson[] = [
  {
    id: "people/mock-1",
    name: "Amara Okafor",
    givenName: "Amara",
    familyName: "Okafor",
    emails: ["amara.okafor@acme.example"],
    phones: [
      { value: "+1 415 555 0101", type: "Work" },
      { value: "+1 415 555 0102", type: "Mobile" },
    ],
    title: "VP of Engineering",
    department: "Engineering",
    external: false,
  },
  {
    id: "people/mock-2",
    name: "Liam Chen",
    givenName: "Liam",
    familyName: "Chen",
    emails: ["liam.chen@acme.example", "lchen@acme.example"],
    phones: [{ value: "+1 415 555 0103", type: "Work" }],
    title: "Senior Software Engineer",
    department: "Engineering",
    external: false,
  },
  {
    id: "people/mock-3",
    name: "Sofia Rossi",
    givenName: "Sofia",
    familyName: "Rossi",
    emails: ["sofia.rossi@acme.example"],
    phones: [
      { value: "+39 02 5550 0104", type: "Work" },
      { value: "+39 333 555 0105", type: "Mobile" },
    ],
    title: "Product Designer",
    department: "Design",
    external: false,
  },
  {
    id: "people/mock-4",
    name: "Kenji Tanaka",
    givenName: "Kenji",
    familyName: "Tanaka",
    emails: ["kenji.tanaka@acme.example"],
    phones: [{ value: "+81 3 5550 0106", type: "Mobile" }],
    title: "Account Executive",
    department: "Sales",
    external: false,
  },
  {
    id: "people/mock-5",
    name: "Priya Nair",
    givenName: "Priya",
    familyName: "Nair",
    emails: ["priya.nair@acme.example", "priya@acme.example"],
    phones: [
      { value: "+44 20 5550 0107", type: "Work" },
      { value: "+44 7700 900108", type: "Mobile" },
    ],
    title: "Head of People",
    department: "People",
    external: false,
  },
  {
    id: "people/mock-6",
    name: "Mateo Fernandez",
    givenName: "Mateo",
    familyName: "Fernandez",
    emails: ["mateo.fernandez@acme.example"],
    phones: [{ value: "+34 91 555 0109", type: "Work" }],
    title: "Financial Controller",
    department: "Finance",
    external: false,
  },
  {
    id: "people/mock-7",
    name: "Ingrid Larsen",
    givenName: "Ingrid",
    familyName: "Larsen",
    emails: ["ingrid.larsen@acme.example"],
    phones: [
      { value: "+47 22 55 01 10", type: "Work" },
      { value: "+47 900 55 111", type: "Mobile" },
    ],
    title: "Marketing Manager",
    department: "Marketing",
    external: false,
  },
  {
    id: "people/mock-8",
    name: "Tunde Adeyemi",
    givenName: "Tunde",
    familyName: "Adeyemi",
    emails: ["tunde.adeyemi@acme.example"],
    phones: [{ value: "+234 1 555 0112", type: "Mobile" }],
    title: "Customer Success Lead",
    department: "Customer Success",
    external: false,
  },
  {
    id: "people/mock-9",
    name: "Hannah Weiss",
    givenName: "Hannah",
    familyName: "Weiss",
    emails: ["hannah.weiss@acme.example", "hweiss@acme.example"],
    phones: [{ value: "+49 30 5550 0113", type: "Work" }],
    title: "Data Scientist",
    department: "Engineering",
    external: false,
  },
  {
    id: "people/mock-10",
    name: "Diego Alvarez",
    givenName: "Diego",
    familyName: "Alvarez",
    emails: ["diego.alvarez@acme.example"],
    phones: [
      { value: "+52 55 5550 0114", type: "Work" },
      { value: "+52 55 5550 0115", type: "Mobile" },
    ],
    title: "Sales Development Representative",
    department: "Sales",
    external: false,
  },
  {
    id: "people/mock-11",
    name: "Zoe Marchand",
    givenName: "Zoe",
    familyName: "Marchand",
    emails: ["zoe.marchand@brightside.example"],
    phones: [{ value: "+33 1 55 50 01 16", type: "Work" }],
    title: "Brand Consultant",
    department: "Design",
    external: true,
  },
  {
    id: "people/mock-12",
    name: "Raj Malhotra",
    givenName: "Raj",
    familyName: "Malhotra",
    emails: ["raj.malhotra@northwind-contractors.example"],
    phones: [{ value: "+91 22 5550 0117", type: "Mobile" }],
    title: "Contract Developer",
    department: "Engineering",
    external: true,
  },
];
