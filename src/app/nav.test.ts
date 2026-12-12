import { describe, expect, it } from 'vitest'
import { navItems, primaryNav } from '@/app/nav'
import { missingSupabaseEnv, supabaseEnv } from '@/lib/supabase'

describe('navigation', () => {
  it('has no duplicate routes', () => {
    const routes = navItems.map((item) => item.to)
    expect(new Set(routes).size).toBe(routes.length)
  })

  it('keeps the phone tab bar at five items', () => {
    expect(primaryNav).toHaveLength(5)
  })
})

describe('supabase env', () => {
  it('reports the missing keys instead of inventing values', () => {
    if (!supabaseEnv.isConfigured) {
      expect(missingSupabaseEnv.length).toBeGreaterThan(0)
    } else {
      expect(supabaseEnv.url).toMatch(/^https:\/\//)
    }
  })
})
