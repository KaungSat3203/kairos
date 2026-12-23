# Kairos — Design System

Version: 1.0

## 1. Brand Identity

### Product
Kairos is an AI-powered personal productivity companion.

Logo: logo is kairo.svg in public folder

### Brand personality
- Intelligent
- Calm
- Futuristic
- Thoughtful
- Precise
- Approachable

### Design philosophy

Kairos should feel like a premium personal productivity workspace powered by intelligent technology.

The logo represents movement, continuity, time, and intelligence. The interface should reflect these concepts without becoming visually overwhelming.

The product must not look like a generic SaaS dashboard or a gaming interface.

**Core principle: Vibrant identity, calm experience.**

## 2. Color Palette

### Brand colors

| Token | Hex | Usage |
|---|---|---|
| brand-cyan | #01CCFE | Highlights, focus indicators |
| brand-azure | #039AF8 | Primary actions, links |
| brand-blue | #0A4FCB | Strong interactive states |
| brand-indigo | #0D3BA9 | AI-related accents |
| brand-violet | #6845D5 | AI intelligence and special emphasis |

### Dark theme

| Token | Hex | Usage |
|---|---|---|
| background | #171A20 | Main application background |
| surface | #20242C | Sidebar and panels |
| surface-elevated | #292F39 | Dialogs and elevated surfaces |
| border | #394352 | Dividers and borders |
| text-primary | #F4F7FB | Main text |
| text-secondary | #AAB5C6 | Secondary information |
| text-muted | #748196 | Less important information |

### Light theme

| Token | Hex | Usage |
|---|---|---|
| background | #F7F9FC | Main application background |
| surface | #FFFFFF | Panels and surfaces |
| surface-elevated | #FFFFFF | Dialogs |
| border | #E3E8EF | Dividers and borders |
| text-primary | #172334 | Main text |
| text-secondary | #5D6B7D | Secondary information |
| text-muted | #8793A3 | Less important information |

### Semantic colors

- Success: #22A879
- Warning: #E9A23B
- Danger: #E45D65
- Information: #039AF8

### Color usage rules

1. Use dark surfaces and neutral backgrounds as the foundation.
2. Use cyan and azure for important actions and active states.
3. Reserve violet and indigo for AI-specific functionality.
4. Gradients should be rare and intentional.
5. Never use gradients as a substitute for visual hierarchy.
6. Maintain readable text contrast.
7. Do not assign random colors to individual components.
8. Support both dark and light themes through shared semantic tokens.

### Brand gradient

Primary gradient:

linear-gradient(120deg, #01CCFE 0%, #039AF8 48%, #6845D5 100%)

Use for:
- Small brand accents
- AI activity indicators
- Selected brand illustrations
- Occasional promotional elements

Do not use it as the background for every card or section.

## 3. Typography

### Font direction

Primary recommendation: Sora.

Instrument Serif is reserved for occasional editorial moments.

- Never introduce additional fonts without a clear reason.
- Avoid excessive bold typography.
- Avoid oversized headings used purely for decoration.
- Maintain a consistent type scale.
- Use tabular numerals for changing numeric values.
- Prioritize readability over visual styling.
- Typography should create hierarchy, not compete for attention.

### Typography rules

- Page titles: 28–36px.
- Section titles: 18–22px.
- Card titles: 15–17px.
- Body text: 14–16px.
- Supporting text: 12–13px.
- Small labels: 11–12px.

Use font weights intentionally:
- 400: Normal content.
- 500: Labels and secondary headings.
- 600: Important headings and buttons.
- 700: Occasional strong emphasis.

Avoid excessive oversized headings and unnecessary uppercase labels.

## 4. Layout and Spacing

Use a consistent 4px spacing foundation.

Suggested spacing scale:
- 4px
- 8px
- 12px
- 16px
- 20px
- 24px
- 32px
- 40px
- 48px
- 64px

### Layout principles

- Keep the main content area readable.
- Use a consistent alignment grid.
- Avoid excessive nested containers.
- Prefer whitespace and dividers over unnecessary cards.
- Keep primary navigation consistent across pages.
- Make responsive behavior intentional.

### Corner radius

- Small controls: 6px.
- Inputs and buttons: 8px.
- Cards and panels: 12px.
- Dialogs: 16px.

Do not make every component excessively rounded.

## 5. Component Language

### Buttons

Primary:
- Azure background.
- White text.
- Subtle hover transition.

Secondary:
- Neutral surface.
- Subtle border.
- Primary text.

Ghost:
- Transparent background.
- No unnecessary border.

Destructive:
- Semantic danger color.

### Cards and panels

- Use neutral surfaces.
- Prefer subtle borders.
- Avoid heavy shadows.
- Do not put every element inside a card.
- Use elevation only when it communicates hierarchy.

### Inputs

- Consistent height.
- Clear focus state.
- Subtle borders.
- Visible labels.
- Useful validation messages.

### Navigation

- Clear active state.
- Restrained brand accent.
- Consistent icon size.
- Avoid unnecessary navigation items.

### Icons

Use one consistent icon library, preferably Lucide.

Avoid mixing unrelated icon styles.

## 6. AI-Specific Visual Language

AI functionality should have a recognizable identity within Kairos.

Use the brand gradient selectively for:
- AI assistant indicators.
- Thinking and processing states.
- AI-generated recommendations.
- Smart suggestions.

AI interactions should feel integrated into the application rather than like a separate chatbot product.

Avoid:
- Glowing everything.
- Animated gradient backgrounds.
- Excessive sparkle icons.
- Constant pulsing animations.
- Decorative AI graphics without purpose.

## 7. Motion and Interaction

Use subtle, purposeful motion.

Suggested durations:
- Hover: 120–160ms.
- Button feedback: 100–150ms.
- Dropdowns: 150–200ms.
- Dialog transitions: 180–220ms.

Animations should communicate state changes and feedback.

Respect reduced-motion preferences.

## 8. Design Anti-Patterns

Avoid automatically generating:
- Generic SaaS dashboard layouts.
- Purple gradients everywhere.
- Glassmorphism everywhere.
- Excessive rounded cards.
- Floating decorative blobs.
- Unnecessary statistics.
- Oversized hero sections inside authenticated dashboards.
- Excessive shadows.
- Randomly colored icons.
- Inconsistent spacing.
- Unnecessary animations.

## 9. Design Implementation Rules

- Store design tokens centrally.
- Use reusable UI components.
- Avoid hardcoding colors in individual components.
- Use semantic theme variables.
- Support dark and light modes.
- Maintain accessibility and contrast.
- Ensure responsive layouts.
- Design empty, loading, error, and success states.
- Follow the same visual system across every feature.

## 10. AI Coding Agent Instructions

Before implementing UI:

1. Read this document.
2. Inspect the existing application.
3. Review existing components and design tokens.
4. Follow the established visual identity.
5. Plan the page hierarchy before coding.
6. Reuse existing components where possible.
7. Implement and visually inspect the result.
8. Refine inconsistent or generic-looking elements.

Do not redesign the entire application when implementing one feature.

Do not introduce new colors, fonts, spacing systems, or component styles without a reason.

## 11. Final Design Principle

Kairos should be recognizable without displaying its logo.

The colors, typography, spacing, component language, and interactions should all communicate the same brand identity.

The goal is not to make Kairos look futuristic.

The goal is to make it feel like a thoughtful, intelligent, beautifully crafted productivity product.