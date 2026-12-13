"""Partner, programme and participant contracts."""

from typing import Annotated, Literal

from pydantic import Field, model_validator

from app.schemas.network import Change, Goal, Input, Note, Reference, Short

OrgId = Annotated[str, Field(pattern=r"^org_[0-9a-f]{24}$")]
Kind = Literal["College", "Company", "Brand"]
Level = Literal["owner", "member"]
Phase = Literal[
    "submitted",
    "reviewing",
    "endorsed",
    "approved",
    "draft",
    "published",
    "running",
    "closed",
    "declined",
]
Uid = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{2,100}$")]
Proof = Annotated[str, Field(min_length=6, max_length=150)]
Version = Annotated[int, Field(ge=0)]


class Verified(Input):
    verification: Proof
    confirmed: bool

    @model_validator(mode="after")
    def require_confirmation(self):
        if not self.confirmed:
            raise ValueError("Verification required.")
        return self


class NewOrg(Verified):
    name: Short
    kind: Kind


class Membership(Verified):
    account: Uid
    level: Level


class Organisation(Input):
    org: OrgId
    name: Short
    kind: Kind
    active: bool
    level: Level | None = None


class Person(Input):
    account: Uid
    alias: str
    level: Level
    active: bool


class Link(Verified):
    reference: Reference


class Proposal(Input):
    objective: Literal["Build skills", "Engage a campus", "Test an idea", "Find talent"]
    pathway: Literal["Campus chapter", "Workshop", "Live project", "Competition", "Research"]
    region: Short
    audience: Short
    requirements: Note
    consent: bool

    @model_validator(mode="after")
    def require_consent(self):
        if not self.consent:
            raise ValueError("Consent required.")
        return self


class Plan(Input):
    title: Short
    summary: Note
    goal: Goal
    eligibility: Annotated[str, Field(min_length=5, max_length=360)]
    location: Short
    deadline: Annotated[str, Field(pattern=r"^\d{4}-\d{2}-\d{2}$")]
    starts: Annotated[str, Field(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$")]


class Command(Input):
    version: Version
    action: Literal[
        "review",
        "endorse",
        "approve",
        "decline",
        "draft",
        "publish",
        "start",
        "close",
        "message",
        "accept",
        "reject",
        "correct",
        "complete",
        "remind",
        "issue",
        "feedback",
    ]
    note: Note | None = None
    participant: Reference | None = None
    plan: Plan | None = None
    present: bool | None = None
    rating: Annotated[int, Field(ge=1, le=5)] | None = None


class Event(Input):
    at: str
    label: str
    author: str
    text: str | None = None


class Participant(Input):
    credential: str | None = None
    reference: Reference
    alias: str
    status: Literal["submitted", "accepted", "declined"]
    present: bool = False
    completed: str | None = None
    rating: int | None = None
    feedback: str | None = None
    motivation: str | None = None


class Entry(Participant):
    uid: Uid
    college: str | None
    history: list[Change]


class Flow(Input):
    phase: Phase = "submitted"
    version: int = 0
    plan: Plan | None = None
    timeline: list[Event] = Field(default_factory=list)
    people: list[Entry] = Field(default_factory=list)


class Workspace(Input):
    org: OrgId
    reference: Reference
    subject: str
    scope: str
    brief: str
    slug: str
    phase: Phase
    version: int
    timeline: list[Event]
    plan: Plan | None
    people: list[Participant]


class Result(Input):
    reference: str
    version: int
    qr: str | None = None
    code: str | None = None
    expires: str | None = None


class Scan(Input):
    code: Annotated[str, Field(min_length=32, max_length=128)]


class Preferences(Input):
    email: bool
    inbox: bool


class Alert(Input):
    key: str
    title: str
    at: str
    delivery: str
    read: bool


class Metrics(Input):
    enquiries: int
    converted: int
    active_partners: int
    applications: int
    accepted: int
    attended: int
    completed: int
    closed: int
    responses: int
    rating: float | None


class Certificate(Input):
    title: str
    recipient: str
    issuer: str
    awarded: str
    credential: str


class Ticket(Input):
    reference: Reference
    title: str
    org: OrgId
    starts: str
    phase: Phase
    version: int
    participant: Participant
