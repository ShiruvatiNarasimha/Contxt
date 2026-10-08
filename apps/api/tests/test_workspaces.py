import pytest
from httpx import AsyncClient

from muse_api.services.workspaces import slugify
from tests.factories import create_workspace, sign_in


@pytest.mark.parametrize(
    ("name", "slug"),
    [
        ("Halcyon", "halcyon"),
        ("Acme, Inc.", "acme-inc"),
        ("Café Zürich", "cafe-zurich"),
        ("  --  ", "workspace"),
        ("日本", "workspace"),
        ("A" * 60, "a" * 32),
    ],
)
def test_slugify(name: str, slug: str) -> None:
    assert slugify(name) == slug


async def test_create_workspace_makes_the_creator_its_owner(client: AsyncClient) -> None:
    tom = await sign_in(client, "tom@halcyon.io", "Tom Becker")
    created = await create_workspace(
        client,
        tom,
        "Halcyon",
        region="eu",
        size="101–500",
        title="COO",
        uses=["Find answers across tools"],
        sample_data=True,
    )

    assert created["slug"] == "halcyon"
    assert created["role"] == "owner"
    assert created["title"] == "COO"
    assert created["region"] == "eu"
    assert created["sample_data"] is True
    me = (await client.get("/v1/me", headers=tom.headers)).json()
    assert [w["slug"] for w in me["workspaces"]] == ["halcyon"]


async def test_slugs_are_unique_and_never_shadow_app_routes(client: AsyncClient) -> None:
    a = await sign_in(client, "a@one.io")
    b = await sign_in(client, "b@two.io")
    first = await create_workspace(client, a, "Halcyon")
    # Another tenant, same name: row-level security hides the first, the constraint doesn't.
    second = await create_workspace(client, b, "Halcyon")
    reserved = await create_workspace(client, b, "Settings")

    assert first["slug"] == "halcyon"
    assert second["slug"] == "halcyon-2"
    assert reserved["slug"] == "settings-2"


async def test_get_workspace_is_404_for_non_members(client: AsyncClient) -> None:
    owner = await sign_in(client, "owner@halcyon.io")
    stranger = await sign_in(client, "stranger@elsewhere.io")
    await create_workspace(client, owner, "Halcyon")

    mine = await client.get("/v1/workspaces/halcyon", headers=owner.headers)
    theirs = await client.get("/v1/workspaces/halcyon", headers=stranger.headers)
    missing = await client.get("/v1/workspaces/nope", headers=stranger.headers)

    assert mine.status_code == 200
    assert mine.json()["name"] == "Halcyon"
    # Not a member looks exactly like not existing.
    assert theirs.status_code == missing.status_code == 404
    assert theirs.json()["detail"] == missing.json()["detail"]


async def test_workspace_routes_require_sign_in(client: AsyncClient) -> None:
    assert (await client.get("/v1/workspaces/halcyon")).status_code == 401
    assert (await client.get("/v1/workspaces/halcyon/members")).status_code == 401
    assert (await client.post("/v1/workspaces", json={"name": "X Co"})).status_code == 401


async def test_members_lists_people_in_this_workspace_only(client: AsyncClient) -> None:
    tom = await sign_in(client, "tom@halcyon.io", "Tom Becker")
    other = await sign_in(client, "zed@other.io", "Zed")
    await create_workspace(client, tom, "Halcyon", title="COO")
    await create_workspace(client, other, "Other Co")

    response = await client.get("/v1/workspaces/halcyon/members", headers=tom.headers)

    assert response.status_code == 200
    members = response.json()["members"]
    assert [(m["name"], m["role"], m["title"]) for m in members] == [("Tom Becker", "owner", "COO")]


async def test_create_workspace_validates_input(client: AsyncClient) -> None:
    tom = await sign_in(client, "tom@halcyon.io")
    bad = [
        {"name": "x"},
        {"name": "Halcyon", "region": "mars"},
        {"name": "Halcyon", "uses": ["x" * 61]},
        {"name": "Halcyon", "owner": "someone-else"},
    ]
    for body in bad:
        response = await client.post("/v1/workspaces", json=body, headers=tom.headers)
        assert response.status_code == 422, body


async def test_admins_rename_a_workspace_and_finish_setup_without_moving_it(
    client: AsyncClient,
) -> None:
    owner = await sign_in(client, "tom@halcyon.io", "Tom Becker")
    await create_workspace(client, owner, "Halcyon")
    renamed = await client.patch(
        "/v1/workspaces/halcyon",
        json={"name": "Halcyon Pay", "onboarded": True},
        headers=owner.headers,
    )
    assert renamed.status_code == 200, renamed.text
    body = renamed.json()
    assert (body["name"], body["slug"]) == ("Halcyon Pay", "halcyon")
    finished = body["onboarded_at"]
    assert finished is not None

    # Finishing again keeps the first time.
    again = await client.patch(
        "/v1/workspaces/halcyon", json={"onboarded": True}, headers=owner.headers
    )
    assert again.json()["onboarded_at"] == finished

    await client.post(
        "/v1/workspaces/halcyon/invitations",
        json={"emails": ["sam@halcyon.io"]},
        headers=owner.headers,
    )
    sam = await sign_in(client, "sam@halcyon.io")
    await client.get("/v1/me", headers=sam.headers)
    refused = await client.patch(
        "/v1/workspaces/halcyon", json={"name": "Sam’s"}, headers=sam.headers
    )
    assert refused.status_code == 403
    bad = await client.patch("/v1/workspaces/halcyon", json={"slug": "x"}, headers=owner.headers)
    assert bad.status_code == 422
