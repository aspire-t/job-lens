import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { JobFilters } from '@/hooks/useJobs'
import type { OptionData } from '@/lib/options'
import { sourceLabel } from '@/lib/compliance'

export function JobFiltersBar({
  filters,
  options,
  onChange,
  onReset
}: {
  filters: JobFilters
  options: OptionData | null
  onChange: (next: JobFilters) => void
  onReset: () => void
}) {
  return (
    <section className="panel p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          筛选项来自你的岗位库与常用词表{options ? `，基于 ${options.fromLibrary} 条岗位` : ''}。
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2 lg:col-span-2">
          <label className="label" htmlFor="filter-query">搜索岗位</label>
          <Input id="filter-query" list="filter-query-options" value={filters.query} onChange={(event) => onChange({ ...filters, query: event.target.value })} placeholder="职位名称、公司或 JD 关键词" />
          <datalist id="filter-query-options">
            {options?.titles.map((item) => <option key={item} value={item} />)}
            {options?.companies.map((item) => <option key={item} value={item} />)}
          </datalist>
        </div>
        <div>
          <label className="label" htmlFor="filter-city">城市</label>
          <Input id="filter-city" list="filter-city-options" value={filters.city} onChange={(event) => onChange({ ...filters, city: event.target.value })} placeholder="如 上海" />
          <datalist id="filter-city-options">
            {options?.cities.map((item) => <option key={item} value={item} />)}
          </datalist>
        </div>
        <div>
          <label className="label" htmlFor="filter-company">公司</label>
          <Input id="filter-company" list="filter-company-options" value={filters.company} onChange={(event) => onChange({ ...filters, company: event.target.value })} placeholder="如 星环科技" />
          <datalist id="filter-company-options">
            {options?.companies.map((item) => <option key={item} value={item} />)}
          </datalist>
        </div>
        <div>
          <label className="label" htmlFor="filter-experience">经验</label>
          <select id="filter-experience" className="field" value={filters.experience} onChange={(event) => onChange({ ...filters, experience: event.target.value })}>
            <option value="">全部经验</option>
            {options?.experience.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="filter-degree">学历</label>
          <select id="filter-degree" className="field" value={filters.degree} onChange={(event) => onChange({ ...filters, degree: event.target.value })}>
            <option value="">全部学历</option>
            {options?.degree.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="filter-source">来源</label>
          <select id="filter-source" className="field" value={filters.source} onChange={(event) => onChange({ ...filters, source: event.target.value })}>
            <option value="">全部来源</option>
            {options?.sources.map((item) => <option key={item} value={item}>{sourceLabel(item)}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="filter-salary">最低薪资 K</label>
          <Input id="filter-salary" type="number" min="0" value={filters.salaryMin} onChange={(event) => onChange({ ...filters, salaryMin: event.target.value })} placeholder={`如 ${options?.salaryRange.min ?? 20}`} />
        </div>
        <div>
          <label className="label" htmlFor="filter-match">最低匹配分</label>
          <Input id="filter-match" type="number" min="0" max="100" value={filters.matchMin} onChange={(event) => onChange({ ...filters, matchMin: event.target.value })} placeholder="如 60" />
        </div>
        <div>
          <label className="label" htmlFor="filter-publish-status">发布状态</label>
          <select id="filter-publish-status" className="field" value={filters.publishStatus} onChange={(event) => onChange({ ...filters, publishStatus: event.target.value })}>
            <option value="">全部发布状态</option>
            <option value="new">一周内发布</option>
            <option value="recruiting">招聘中</option>
            <option value="unknown">发布时间未知</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="filter-sort">排序</label>
          <select id="filter-sort" className="field" value={filters.sort} onChange={(event) => onChange({ ...filters, sort: event.target.value })}>
            <option value="recent">最近发现</option>
            <option value="freshness">发布新鲜度</option>
          </select>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button variant={filters.watched ? 'primary' : 'secondary'} onClick={() => onChange({ ...filters, watched: !filters.watched })}>
          {filters.watched ? '只看收藏' : '全部岗位'}
        </Button>
        <Button variant="ghost" onClick={onReset}>重置</Button>
      </div>
    </section>
  )
}
