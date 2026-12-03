from django.urls import reverse


def test_api_openapi_schema_is_served(client):
    response = client.get(reverse("api-1.0.0:openapi-json"))
    assert response.status_code == 200
