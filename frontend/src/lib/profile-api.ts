export type DietChoice = 'veg' | 'jain' | 'eggetarian' | 'nonveg'

export type ProfileFormValues = {
  city: string
  address: string
  diet: DietChoice
  allergens: string[]
  default_budget: number
}

export type SavedProfile = ProfileFormValues & {
  user_id: string
}

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, '') || 'http://localhost:8000'

async function profileRequest<T>(
  token: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(API_BASE_URL + '/api/profile', {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + token,
      ...options.headers,
    },
  })

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as
      | { detail?: string }
      | null
    throw new Error(body?.detail || 'Genie could not save your profile. Please try again.')
  }

  return (await response.json()) as T
}

export async function getSavedProfile(token: string): Promise<SavedProfile | null> {
  try {
    return await profileRequest<SavedProfile>(token)
  } catch (error) {
    if (error instanceof Error && error.message === 'Complete your delivery profile first') {
      return null
    }
    throw error
  }
}

export function saveProfile(
  token: string,
  values: ProfileFormValues,
): Promise<SavedProfile> {
  return profileRequest<SavedProfile>(token, {
    method: 'PUT',
    body: JSON.stringify(values),
  })
}
