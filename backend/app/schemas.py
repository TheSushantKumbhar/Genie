from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Diet = Literal["veg", "jain", "eggetarian", "nonveg"]
VegType = Literal["veg", "egg", "nonveg"]


class ProfileInput(BaseModel):
    city: str = Field(min_length=2, max_length=80)
    diet: Diet
    allergens: list[str] = Field(default_factory=list)
    default_budget: int = Field(default=500, ge=0, le=100_000)
    address: str | None = Field(default=None, max_length=500)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    @field_validator("allergens")
    @classmethod
    def normalize_allergens(cls, values: list[str]) -> list[str]:
        return sorted({value.strip().lower().replace(" ", "_") for value in values if value.strip()})


class EvalTokenInput(BaseModel):
    city: str = Field(min_length=2, max_length=80)
    diet: Diet
    allergens: list[str] = Field(default_factory=list)
    budget: int = Field(default=500, ge=0, le=100_000)
    address: str | None = Field(default=None, max_length=500)

    @field_validator("allergens")
    @classmethod
    def normalize_allergens(cls, values: list[str]) -> list[str]:
        return sorted({value.strip().lower().replace(" ", "_") for value in values if value.strip()})

    def profile_input(self) -> ProfileInput:
        return ProfileInput(
            city=self.city,
            diet=self.diet,
            allergens=self.allergens,
            default_budget=self.budget,
            address=self.address,
        )


class ProfileOutput(ProfileInput):
    model_config = ConfigDict(from_attributes=True)
    user_id: str


class RestaurantOutput(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    description: str
    rating: float
    is_open: bool
    open_hours: str
    price_band: int
    estimated_eta_minutes: int
    safe_menu_items: int


class RestaurantToolOutput(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    rating: float
    is_open: bool
    open_hours: str
    price_band: int
    estimated_eta_minutes: int
    safe_menu_items: int


class DishOutput(BaseModel):
    id: str
    restaurant_id: str
    name: str
    veg_type: VegType
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    price: int
    prep_minutes: int
    rating: float
    estimated_eta_minutes: int


class CartItemInput(BaseModel):
    dish_id: str = Field(min_length=2, max_length=16)
    quantity: int = Field(default=1, ge=1, le=50)


class CartItemQuantityInput(BaseModel):
    quantity: int = Field(ge=0, le=50)


class CartItemOutput(BaseModel):
    dish_id: str
    name: str
    quantity: int
    unit_price: int
    line_total: int
    veg_type: VegType
    spice_level: int
    allergens: list[str]


class CartOutput(BaseModel):
    id: str
    restaurant_id: str | None
    restaurant_name: str | None = None
    version: int
    items: list[CartItemOutput]
    total: int
    estimated_eta_minutes: int | None


class PreviewInput(BaseModel):
    high_budget_acknowledged: bool = False


class PreviewOutput(BaseModel):
    confirmation_id: str
    expires_at: str
    restaurant_id: str
    total: int
    estimated_eta_minutes: int
    requires_extra_confirmation: bool
    high_budget_acknowledged: bool
    items: list[CartItemOutput]


class OrderItemOutput(BaseModel):
    dish_id: str
    dish_name: str
    quantity: int
    unit_price: int
    line_total: int


class OrderOutput(BaseModel):
    id: str
    restaurant_id: str
    status: str
    total: int
    estimated_eta_minutes: int
    delivery_address: str | None
    placed_at: str
    items: list[OrderItemOutput]


class PlaceOrderInput(BaseModel):
    confirmation_id: str = Field(min_length=36, max_length=36)


class ChatInput(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: str | None = Field(default=None, min_length=36, max_length=36)


class ChatMessageOutput(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ConversationSummary(BaseModel):
    id: str
    title: str
    preview: str
    message_count: int
    created_at: str
    updated_at: str


class ConversationOutput(BaseModel):
    id: str
    title: str
    messages: list[ChatMessageOutput]
    pending_confirmation: bool = False
    requires_budget_ack: bool = False
    created_at: str
    updated_at: str
