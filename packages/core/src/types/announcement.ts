/**
 * Announcement types.
 */

export type AnnouncementPlatform = 'ios' | 'android'
export type AnnouncementVersionOperator = 'lt' | 'lte' | 'gt' | 'gte'
export type AnnouncementTargeting =
  | {
      mode: 'announcement'
      platform: 'all' | AnnouncementPlatform
      version?: { operator: AnnouncementVersionOperator; value: string }
      urls?: Partial<Record<AnnouncementPlatform, string>>
    }
  | { mode: 'optional_update'; targetVersions: Partial<Record<AnnouncementPlatform, string>> }

export type Announcement = {
  id: string
  title: string
  content: string
  button_text?: string | null
  action_url?: string | null
  image_url?: string | null
  type: string
  target_users: string
  is_active: boolean
  created_at: string
  end_at?: string
  targeting?: AnnouncementTargeting | null
}
