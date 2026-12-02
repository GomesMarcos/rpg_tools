import random

from faker import Faker
from faker.config import AVAILABLE_LOCALES

fake = Faker(
    locales=[
        "fr_FR",
        "it_IT",
        "en_EN",
        "pt_BR",
    ]
)

if __name__ == "__main__":
    amount = int(input("Insert the amount of names (max of 500): "))
    if 1 <= amount <= 500:
        _ = [print("***" * 8 + "\n" + "".join(fake.name())) for _ in range(amount)]
        print("***" * 8)
