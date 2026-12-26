import { Drumstick, Egg, Flower2, Leaf, type LucideIcon } from 'lucide-react'
import type { DietChoice } from '@/lib/profile-api'

export const CITY_OPTIONS = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
]

export const DIET_OPTIONS: {
  value: DietChoice
  label: string
  detail: string
  icon: LucideIcon
}[] = [
  { value: 'veg', label: 'Vegetarian', detail: 'Plant-forward', icon: Leaf },
  { value: 'jain', label: 'Jain', detail: 'No root vegetables', icon: Flower2 },
  { value: 'eggetarian', label: 'Eggetarian', detail: 'Veg + eggs', icon: Egg },
  { value: 'nonveg', label: 'Non-vegetarian', detail: 'Everything goes', icon: Drumstick },
]

export const ALLERGEN_OPTIONS = [
  { value: 'peanut', label: 'Peanuts' },
  { value: 'dairy', label: 'Dairy' },
  { value: 'gluten', label: 'Gluten' },
  { value: 'soy', label: 'Soy' },
  { value: 'tree_nut', label: 'Tree nuts' },
  { value: 'egg', label: 'Egg' },
  { value: 'shellfish', label: 'Shellfish' },
]
