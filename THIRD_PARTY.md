# Work of others

The code in this repository is our own, under the [MIT licence](LICENSE). It uses these
packages. They are not copied here: Muse or your computer installs them, each with its own
licence text. A copy that is built holds parts of them.

| Package | Used for | Licence |
| --- | --- | --- |
| React, React DOM | Screens | MIT |
| TanStack Query | Loading data | MIT |
| Recharts, with D3 and Victory Vendor | Charts | MIT, ISC, BSD-3-Clause |
| Lucide | All icons | ISC |
| Drizzle ORM | App database | Apache-2.0 |
| Zod | Checking what comes in | MIT |
| fflate | Unpacking Excel files | MIT |
| unpdf, with PDF.js by Mozilla | Reading PDF files | MIT, Apache-2.0 |
| Tailwind CSS, tailwindcss-safe-area | Styles | MIT |
| TypeScript, Bun, Biome | Building and checking | Apache-2.0, MIT, MIT or Apache-2.0 |

**Fonts.** Albert Sans, Lato and Source Code Pro, unchanged, under the SIL Open Font License 1.1. The files
and their licence texts are in `app/client/src/assets/fonts`.

**Muse.** The app is built with Meta's library for Spaces, which Muse supplies. It is not in
this repository. `tools/local/sdk` is a small stand-in written for the tests; it copies the names
the app calls, not the code. The few lines that start the app (`client/build.mjs`, `client/index.html`,
`client/src/main.tsx`) follow the shape Muse asks for.

**Logo.** Our own drawing (`docs/logo.svg`).

**Names.** Muse, Google Sheets and the names of banks and shops belong to their owners. They are used
only to say what the app works with, or to recognise a statement. None of them has a part in this project.

Before a new package, picture, icon or text by somebody else goes in: check that its licence allows it,
and add a line here in the same pull request.
