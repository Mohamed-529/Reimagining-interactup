"""Initial editorial directory. Sources in docs/SOURCES.md. Never overwrite operator edits."""

from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import UpdateOne

from app.schemas.network import Programme

DIRECTORY = (
    (
        "startup-launchpad",
        "Startup Launchpad",
        "Entrepreneurship",
        "Founders",
        "Peer workshop",
        "Bring an early idea or prototype. Compare launch challenges with other builders "
        "and look for collaborators who can fill a gap in your team.",
        "For aspiring founders and students working on an idea. Prepare a short pitch.",
    ),
    (
        "mind-nutrients",
        "Mind Nutrients",
        "Industry",
        "Students",
        "Peer learning",
        "Pick a topic in AI, valuation or business strategy. Study it independently, "
        "then teach it to a small peer group in ten minutes.",
        "Students across disciplines. Participation is by invitation.",
    ),
    (
        "student-community",
        "Core Student Community",
        "Competitions",
        "Students",
        "Contests & interviews",
        "Try a mock interview with peers or prepare for a speaking competition. Bring a "
        "question you would like to practise answering.",
        "Students from all academic streams. Individual contests have their own entry rules.",
    ),
    (
        "live-projects",
        "Live Projects",
        "Industry",
        "Students",
        "Field projects",
        "Explore how student teams conduct market research and field audits. Past "
        "assignments include observing customer service and checking stock.",
        "Student interest only. Project hosts set location and selection criteria.",
    ),
    (
        "fluency",
        "Fluency & Weekend Sessions",
        "Communication",
        "Everyone",
        "Speaking circle",
        "Practise impromptu debate and conversation with peers. Try a short pitch in the "
        "Speaking Studio before joining a group.",
        "For people building confidence in speaking. Check session requirements with the "
        "organiser.",
    ),
    (
        "inspiretalk",
        "InspireTalk",
        "Leadership",
        "Everyone",
        "Speaker sessions",
        "Hear how founders and industry leaders make decisions. Bring a leadership "
        "question about your team or your first project.",
        "For students, professionals and founders. Check event-specific eligibility.",
    ),
    (
        "connect-circle",
        "Connect Circle",
        "Community",
        "Everyone",
        "Peer circle",
        "Meet peers outside your usual group. Start a conversation around a shared "
        "interest or an experience of adjusting to campus life.",
        "For people looking for a peer community. Check membership with the organiser.",
    ),
    (
        "professionals",
        "InteractUp Professionals",
        "Community",
        "Professionals",
        "Networking",
        "Talk about a career transition with people from other industries and compare "
        "how they approach a job search.",
        "For working professionals interested in cross-industry conversations.",
    ),
)


async def prepare_directory(db: AsyncIOMotorDatabase) -> None:
    from app.repositories.life import prepare

    await prepare(db)
    await db.opportunities.create_index("slug", unique=True)
    await db.intake.create_index("reference", unique=True)
    await db.intake.create_index("fingerprint", unique=True)
    await db.intake.create_index([("owner", 1), ("created_at", -1)])
    await db.intake.create_index([("kind", 1), ("created_at", -1), ("reference", 1)])
    seeds = []
    for slug, title, goal, audience, format_name, summary, eligibility in DIRECTORY:
        item = Programme(
            slug=slug,
            title=title,
            goal=goal,
            audience=audience,
            format=format_name,
            summary=summary,
            eligibility=eligibility,
            location="Confirm with organiser",
            status="published",
            intake="interest",
            version=1,
        )
        seeds.append(UpdateOne({"slug": slug}, {"$setOnInsert": item.model_dump()}, upsert=True))
    await db.opportunities.bulk_write(seeds, ordered=True)
