# 02: Three-tier visual separation for chat turns and Citations tray

**What to build:** Establish a clear three-tier visual hierarchy for each conversation turn within the Shelly's Indigenous Bistro color palette so the user's question, the assistant's answer, and supporting **Citations** no longer visually blend together. Style the user question as a right-aligned warm terracotta-tinted bubble, elevate the Policy Assistant answer into a crisp light card with a sage left accent border, and move the **Citations** list *outside* the assistant answer card into a separate recessed sibling tray underneath with a clear `Grounded Citations (N)` heading.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] User question bubbles render as a right-aligned warm terracotta-tinted surface clearly distinct from the page background and assistant answer card.
- [ ] Policy Assistant answer cards render as an elevated light surface with a crisp border, subtle shadow, and a sage left accent border.
- [ ] The **Citations** section is rendered as a separate sibling region below the assistant answer card (outside the answer `<article>`), styled as a recessed warm parchment tray with a clear `Grounded Citations (N)` heading.
- [ ] Existing **Citation** card interactions (clicking an inline **Citation** marker to scroll, highlight, and expand the corresponding card, plus opening the underlying **Policy Document**) continue to work seamlessly across the separated answer card and **Citations** tray.
- [ ] The three-tier stacked layout remains clean and readable on both desktop and narrow mobile viewports.
- [ ] Top-level frontend UI tests verify that the **Citations** tray renders outside the assistant answer card with the `Grounded Citations (N)` heading and preserves inline-to-card interaction.
