import { PreferenceForm } from '@/components/preferences/preference-form'
import { GreetingProfileForm } from '@/components/greeting/greeting-profile-form'
import { ResumeUpload } from '@/components/match/resume-upload'

export default function PreferencesPage() {
  return (
    <div className="space-y-7">
      <section className="rounded-2xl border border-white/10 bg-surface px-7 py-7">
        <div className="mb-3 flex items-center gap-2 text-sm text-cyan-200">
          <span className="h-2 w-2 rounded-full bg-brand-cyan" aria-hidden />
          匹配设置
        </div>
        <h1 className="hero-title">偏好与匹配</h1>
        <p className="muted-copy mt-2">告诉职览你关心什么，保存后会自动重新计算已导入岗位的匹配分。</p>
      </section>
      <PreferenceForm />
      <GreetingProfileForm />
      <ResumeUpload />
    </div>
  )
}
