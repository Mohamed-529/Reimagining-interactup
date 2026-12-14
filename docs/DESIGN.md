# The Living Network · design decision record, 13 December 2026

## Observations and hypotheses

At 680a1d9 the first screen at 360, 768 and 1440 led with streaks and a 3D ornament. The inspector and audience dock occupied the bottom. A visitor had no programme URL or route to propose a collaboration. The official site lists initiatives, projects, campus work and forms in separate panels. Easier discovery and a single intake process are product hypotheses. They need student and operator interviews.

## Journey, information architecture and low fidelity layouts

- Student or visitor → / → goal or Explore → /explore?goal=… → /explore/:slug → official pathway or explicit local application → /account/applications. Public browsing, sign in only to submit or retrieve a personal record. Show the match reason, deadline and eligibility before the action.
- Curious visitor → /ecosystem → select a connected topic → matching initiatives → detail. /impact connects documented work to participants, the source and relevant next steps.
- College or company → /partners → choose organisation and objective → outline programme, participants and region → consent and submit → keep receipt. Operator → /admin → review and change status or publish/edit an opportunity.
- Member → /studio → circles, practice and passport. Reviewer → /verify → signature and revocation result. Preserve the passport query. Keep test diagnostics out of the public experience.

Desktop wireframes in reading order

    brand          Explore  Ecosystem  Community  Partners  Studio       account
    [why + headline          ][connected human editorial portrait           ]
    [explanation + primary action / partner link                            ]
    [choose a goal  →  matching initiatives                                 ]
    [three featured opportunities with category, eligibility and action      ]
    [network entry → community evidence → partner invitation → footer        ]

    Explore        search / audience / goal         → linked result list
    Details        initiative and expectations     | facts and next step
    Network        connected topics + selector     | matching content
    Partners       value and step indicator       | short labelled field group
    Admin          queue / programmes              | record / permitted actions

Mobile stacks in source order. Replace the nav row with a disclosure and Escape return, keep account access, stack fields and actions, wrap filters. Static, keyboard-operable topic controls always expose the same links. No autoplay or captured scrolling.

## Art direction and component contract

Use the violet family of the official site on warm paper with ink type. Inter for legibility, italic Instrument Serif for one emphasized idea. Use a layered monochrome illustrative portrait with a violet disc and precise orbital lines as the editorial focal point. Reprise the orbit in the actual programme map. Original mark and imagery are proposals. Neither the illustration nor the copy implies a testimonial. Use a wide two-column grid, generous outer gutters, small tracked labels, thin rules and small radii on fields. Strong filled actions, quiet directional links, visible focus, minimum 44px controls where practical. Reserve dark surfaces for the map and member tools.

Headings precede controls. Use native links for history and forms with explicit labels, field constraints, inline recovery, preserved values, pending lock, live receipts only from server responses, empty states and retry. Keep the existing focus-trapped auth dialog. Retire the public demo dock, hero, floating diagnostics and duplicated previews from the default path. Keep the tools and preview honesty tests in their appropriate contexts. To roll back restore the prior app entry, tests and styles together from 680a1d9. Preserve all stored records.

## Verification contract

Check three viewport widths, keyboard, reduced motion, missing WebGL, real linked routes, both enquiry types, authorised status transitions, duplicate and failure paths, real database restart, private-data isolation, existing security and studio tests, bundle and Lighthouse. Production launch requires editorial, privacy, domain and infrastructure review.

## 14 December · One brand, different experiences

Design hypothesis: visitors need a visual way to pick a path, participants need their next action, and operators need to find a record quickly. Keep warm paper, violet, Inter, italic Instrument Serif and the orbit mark. The following reading order doubles as the interaction map. Narrow screens stack in this order.

| Surface | Composition and interaction |
|---|---|
| Home | Portrait and kinetic headline → audience switch → scroll-linked handoff between student, campus and industry |
| Explore | Search and goal index → animated results → inline eligibility preview |
| Detail | Programme title → selectable journey milestones → deadline and live response length → receipt |
| Network | Connected atlas → focus node in either projection → contextual initiative links |
| Partners | Clay workshop → organisation choice → illustrated guidance and three-step brief |
| Community | Catalogue count → audience breakdown and linked bars → fieldwork notes. Keep participant outcomes private. |
| Studio | Practice navigation → real microphone spectrum and time ruler → evidence review |
| Passport | Tilted membership document → evidence and scoped presentation → verification or revoke |
| Student | Application journal → decision and next action → session milestones |
| Partner | Stage index → decisions and attendance register → dated outcomes |
| Admin | Queue totals → narrow to actionable work → inspect and update |
| Verify | Presentation → server verdict → issuer and claims disclosure |

Acceptance requires preserving server authority, deep links, keyboard access and native scrolling. No additional user data is collected. Use reduced-motion static states, readable lists for graphs and the existing flat map fallback. Empty, failed or revoked records never advance a milestone.
