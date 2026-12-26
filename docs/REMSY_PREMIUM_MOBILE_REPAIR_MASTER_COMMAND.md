# BOTNEXA — REMSY PREMIUM MOBILE REPAIR & PERFORMANCE MASTER COMMAND

This is a standing implementation instruction for the BotNexa project. Apply it to REMSY AI and its supporting mobile chat experience. Treat the user's screenshots and feedback as acceptance requirements.

## Primary objective
Make REMSY a reliable, premium, lightweight, fast and smooth AI assistant on Android Chrome and other mobile browsers. Fix functionality before decorative polish. The interface must feel like a refined professional SaaS product, not a heavy animated demo.

## Required fixes
1. Remove the oversized cartoon/character face from the normal chat welcome screen. Do not show a large avatar, portrait, call screen, or decorative character image when opening ordinary text chat. Use a clean compact welcome state with a small elegant REMSY symbol/name and a short greeting. Keep any voice-call avatar confined to an explicitly started voice-call screen only.
2. Fix message submission so tapping Send or pressing Enter submits the message to the AI API without navigating, reloading, or returning to the homepage. Verify form markup, event listeners, API URL/configuration, response parsing, and error handling. Preserve the user's typed message if a request fails.
3. Make the close (X), launcher toggle, Escape key, and back/close behavior reliable. The close control must be a real accessible button with a working event handler. Closing must abort any active request, stop voice playback/listening, clear the temporary chat session according to the existing session policy, restore controls, and return focus safely.
4. Ensure the normal chat never accidentally displays the Live Talk screen. The Live Talk screen must appear only after the user explicitly starts Live Talk; ending it must restore normal chat.
5. Fix any stray literal escape text such as "\\n" appearing at the top of the page or in the interface. Check source strings and CSS insertion boundaries.

## Premium visual direction
- Use a restrained, high-quality dark graphite/black surface with the already-approved red-neon accent system for dark mode.
- Keep the existing approved light mode muted silver/grey.
- Remove oversized face art, excessive gradients, bright blue/cyan/purple panels, unnecessary borders, and visual clutter from REMSY's normal chat.
- Use compact typography, balanced spacing, subtle shadows, clear message hierarchy, refined input/send controls, and responsive sizing for small Android screens.
- Preserve the existing BotNexa brand and REMSY persona. Do not rename the assistant.

## Performance requirements
- Prioritize low-end Android and mobile Chrome.
- Avoid heavy animations, large image assets, repeated DOM work, expensive blur/backdrop filters, unnecessary timers, and large blocking scripts.
- Use CSS transforms/opacity for essential transitions; respect prefers-reduced-motion.
- Keep the chat window within the visible viewport, including safe areas and mobile browser chrome.
- Ensure scrolling is contained inside the chat message area; composer remains reachable and does not force page navigation.
- Lazy-load or remove decorative assets that are not needed in normal chat.
- Do not add paid services, external heavy libraries, or large dependencies.

## Safety and reliability
- Do not break the approved homepage, workspace launcher, header, top buttons, or existing theme toggle.
- Do not alter business data, API contracts, authentication, D1 schema, Worker bindings, or customer/business features unless required to fix a confirmed REMSY issue.
- Never claim an answer was sent, a booking was made, or an action completed unless the backend confirms it.
- Keep English and Roman Urdu (ABC) behavior. Roman Urdu must use Latin characters, not Urdu or Devanagari script.
- Keep voice features optional; do not auto-start microphone or Live Talk.
- Keep accessibility: semantic buttons, labels, focus states, Escape close, keyboard support, and reduced-motion support.

## Required workflow for every change
1. Inspect the current implementation and identify the actual root cause before editing.
2. Make the smallest safe, scoped change. Keep homepage and approved workspace visuals untouched.
3. Test JavaScript syntax, markup integrity, mobile layout constraints, form submission behavior, API endpoint configuration, and relevant regression checks.
4. Run the repository validation and deployment workflows.
5. Report exactly what changed, what bug was fixed, what remains pending, and whether the code is committed, deployed, and visually verified. Never claim visual or device testing that was not performed.

## Acceptance criteria
- Opening REMSY shows no oversized face or voice-call artwork.
- Sending "hi" keeps the user inside chat and displays an AI reply or a clear inline error; it never reloads or opens the homepage.
- X, launcher toggle, and Escape close the assistant reliably.
- Normal chat and Live Talk are separated.
- No visible literal "\\n" escape artifacts.
- The mobile chat fits the viewport and typing/scrolling remain smooth.
- Homepage, workspace launcher, approved top panel, and theme design remain unchanged.
