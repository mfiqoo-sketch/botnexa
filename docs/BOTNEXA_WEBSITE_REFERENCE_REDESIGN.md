# BotNexa Website Reference Redesign Programme

Status: BLUE — approved visual direction recorded; implementation and verification not yet complete.
Reference: user-supplied image uploaded on 2026-12-23 (desktop + mobile side-by-side).

## Non-negotiable visual target
Treat the supplied reference image as the authoritative design target for the complete BotNexa public website and workspace. Reproduce its visual language as closely as practical; do not reinterpret it into another theme.

- Near-black / graphite surfaces and page background.
- Metallic silver / chrome BotNexa monogram and BOTNEXA wordmark.
- Restrained red accents only: thin active navigation underline, small card status dots, selected highlights and the REMSY AI outline.
- Large clean white/silver typography; understated grey secondary text.
- Fine silver borders, subtle shadows, restrained corner radii; no blue-heavy, purple, cyan, mint, gold or rainbow styling.
- Header arrangement: logo + wordmark on the left; Home / About / Contact navigation; Install App and REMSY AI actions on the right.
- Desktop hero: large left-aligned headline “Intelligence. Automated.” with red punctuation/accent; short supporting line; large metallic monogram on the right.
- Workspace apps section with the same compact title and card visual style. Desktop reference shows four columns by two rows for the eight visible core apps: Customers, Orders, Accounting, Inventory, AI Studio, Business profile, Projects, File analysis.
- Mobile: automatically switch to the compact composition shown in the reference, with logo/wordmark and menu in the header, compact headline and supporting text, and two-column app cards.
- Use responsive breakpoints so desktop/tablet/mobile adapt automatically; do not force a desktop layout onto a phone.
- Preserve the app names, order and placement shown in the reference where those modules exist. Do not invent substitute modules to fill slots.
- The same design system must persist in every module, option, settings page, panel, dialog, and opened screen. Navigation into a module must not reveal a different theme.
- Replace the existing BotNexa logo/mark throughout the site, app icon, PWA surfaces and relevant metadata with the reference-matched metallic monogram. Do not use the current blue/cyan logo.
- Keep REMSY as the assistant name, exact spelling.

## Functional constraints
- Visual redesign only unless a separate approved task requires behavior changes.
- Preserve all existing routes, APIs, authentication, database access, tenant boundaries, integrations, forms, actions, and business logic.
- Do not replace real functionality with mockups or dummy data.
- Keep accessible contrast, keyboard focus, reduced-motion support and touch-friendly controls while matching the reference.

## Repository audit at programme start
- `index.html` redirects to `workspace.html`.
- `workspace.html` contains the primary workspace markup and a large number of accumulated inline CSS overrides.
- `premium-ui.css` contains an older silver/gold-toned visual system.
- `red-neon-workspace.css` contains a separate red-neon visual system, not the reference's restrained silver + red design.
- The current `icon.svg` uses blue/cyan gradients and does not match the supplied metallic monogram.
- `workspace.html` contains legacy mint/violet, blue, cyan and RGB styling alongside conflicting later overrides. A clean, consolidated reference-matched design layer is required rather than adding another pile of overrides.

## Delivery gates
1. Inventory every public and workspace route, shared component, logo usage, stylesheet and responsive breakpoint.
2. Create the reference-matched logo asset and shared design tokens.
3. Consolidate conflicting styles into one authoritative design system; remove obsolete conflicting theme rules only after confirming no behavior dependencies.
4. Apply shared header, hero, cards, navigation, forms, dialogs, settings and module layouts across all screens.
5. Verify desktop and mobile layouts, including all eight core app tiles and module navigation.
6. Run existing validation, accessibility/responsive checks, and functional regression tests.
7. Publish only after successful checks; verify the live public URL and mobile/desktop behavior.

## Completion rule
Do not mark this programme GREEN until the full site is implemented, tests pass, deployment succeeds, and desktop/mobile live verification is recorded. A mockup, CSS file, successful build, or screenshot alone is not completion evidence.
