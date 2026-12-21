import { PreferenceForm } from '@/components/preferences/preference-form'
import { ResumeUpload } from '@/components/match/resume-upload'

export default function PreferencesPage() {
  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight">偏好与匹配</h1>
        <p className="mt-1 text-sm text-slate-400">告诉职览你关心什么。保存后会自动重新计算已导入岗位的匹配分。</p>
      </section>
      <PreferenceForm />
      <ResumeUpload />
    </div>
  )
}
