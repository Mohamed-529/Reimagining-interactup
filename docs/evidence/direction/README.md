# InteractUp visual review · 14 December 2026

[Before recording](baseline.mp4) · [After walkthrough](walkthrough.mp4)

Open a width to compare the original on the left with the redesign on the right. The last two rows show additional after-only views. The recordings are silent Chromium captures. The baseline includes viewport changes. The walkthrough follows the new controls without submitting a public enquiry.

The baseline is commit `91d2cd1`. Both builds used the same browser fixture and an isolated MongoDB database. Signed-in examples use test identities. The linked register shows the lifecycle test programme. Records and dates in that example are test inputs. Neither the screenshots nor the footage are application content.

| Page | Interaction | Phone | Tablet | Desktop |
|---|---|---|---|---|
| Home | Kinetic headline, audience artwork and destination switch, scroll-linked project handoff | [375](home375.webp) | [768](home768.webp) | [1440](home1440.webp) |
| Explore | Goal shortcuts, position transitions, keyboard previews | [375](explore375.webp) | [768](explore768.webp) | [1440](explore1440.webp) |
| Opportunity | Programme steps, deadline guidance and application length feedback | [375](detail375.webp) | [768](detail768.webp) | [1440](detail1440.webp) |
| Ecosystem | Selected edge, damped camera and next connection in both modes | [375](map375.webp) | [768](map768.webp) | [1440](map1440.webp) |
| Partners | Clay diorama, organisation guidance and stepped brief | [375](partners375.webp) | [768](partners768.webp) | [1440](partners1440.webp) |
| Community | Live audience chart, linked programme counts and fieldwork disclosures | [375](impact375.webp) | [768](impact768.webp) | [1440](impact1440.webp) |
| Studio | Instrument navigation, scenarios and coaching reveal | [375](studio375.webp) | [768](studio768.webp) | [1440](studio1440.webp) |
| Passport | Tilting credential, evidence timeline and scoped presentation | [375](passport375.webp) | [768](passport768.webp) | [1440](passport1440.webp) |
| My Journey | Decision filter, dated application timeline and next action | [375](journey375.webp) | [768](journey768.webp) | [1440](journey1440.webp) |
| Student workspace | Session filters, attendance progress and status-specific recommendation | [375](student375.webp) | [768](student768.webp) | [1440](student1440.webp) |
| Partner workspace | Stage filters, review history and scoped reports once linked | [375](partner375.webp) | [768](partner768.webp) | [1440](partner1440.webp) |
| Admin queue | Page search, actionable filter and saved status | [375](admin375.webp) | [768](admin768.webp) | [1440](admin1440.webp) |
| Administration | Organisation selector, verified intake linking and date controls | [375](console375.webp) | [768](console768.webp) | [1440](console1440.webp) |
| Verification | Server verdict, revocation and issuer disclosure | [375](verify375.webp) | [768](verify768.webp) | [1440](verify1440.webp) |
| Account | Mode switch and resettable password visibility | [375](auth375.webp) | [768](auth768.webp) | [1440](auth1440.webp) |
| Missing page | Explore and home recovery paths | [375](missing375.webp) | [768](missing768.webp) | [1440](missing1440.webp) |
| Practice instrument | Live microphone spectrum, elapsed time and feedback | [375](booth375.webp) | [768](booth768.webp) | [1440](booth1440.webp) |
| Linked partner | Filtered participant register, approval and attendance actions | [375](register375.webp) | [768](register768.webp) | [1440](register1440.webp) |

## Acceptance review

- **Creativity** · The cover switches artwork with audience intent, the workshop guides a brief and the map selects published work. Distinct visual directions are visible in the comparisons. No independent jury evaluation has taken place.
- **Quality** · The release checks include a 375/768/1440 pixel inspection, additional 360 pixel overflow tests, keyboard controls, reduced motion, WebGL failure, guarded writes, limited presentations and revocation. The design tests include malformed credentials and an unavailable verifier. A separate Chromium virtual microphone check produced 11 distinct canvas frames in 12 samples and reset to 30.0 seconds after a prompt change. Physical audio hardware, a live transcription service and independent WCAG 2.2 AA certification remain unverified.
- **Real-world potential** · The isolated MongoDB journey spans organisation access, decisions, publication, application, selection, check-in, completion, feedback, verification and revoked membership. Public editorial examples explain the process. Only authorised users see programme outcomes. Production readiness still depends on owner review of content and user research, real provider credentials, field performance and device testing.

## Performance method

Lighthouse 13.8 mobile lab measurements on the compiled preview, one run per route per version. Scores are directional and subject to machine variability. The first Explore build scored 84 and transferred 228,433 bytes. Switching its result movement to native Web Animations removed a shared 48.24 kB compressed Motion import. A scripted Industry filter check observed two animated rows and no animations with reduced motion enabled.

The entry script increased from 80.07 to 80.91 kB gzip and CSS from 15.07 to 18.00 kB gzip. The Explore route chunk increased from 2.39 to 3.14 kB gzip. The clay image adds 124,962 bytes when loaded. Vite still warns about the lazy 953 kB uncompressed 3D chunk.

| Route | Performance before → after | Accessibility before → after | LCP before → after | CLS before → after | Transferred bytes before → after |
|---|---|---|---|---|---|
| Home | 99 → 100 | 100 → 100 | 1.7 → 1.6 s | 0 → 0 | 231,394 → 228,583 |
| Explore | 99 → 97 | 100 → 100 | 2.1 → 2.4 s | 0 → 0 | 175,411 → 180,778 |
| Partners | 99 → 98 | 100 → 100 | 2.1 → 2.2 s | 0 → 0 | 171,235 → 300,498 |

The final application build is `abe86a6`. The public walkthrough includes the optimized filtering code. The full local run passed 38 Playwright tests with retries disabled, 101 Pytests, both TypeScript projects, ESLint, Ruff lint and format, and the production build.
