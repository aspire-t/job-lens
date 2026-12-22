import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { JobFilters } from '@/hooks/useJobs'

export function JobFiltersBar({
  filters,
  onChange,
  onReset
}: {
  filters: JobFilters
  onChange: (next: JobFilters) => void
  onReset: () => void
}) {
  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-[260px] flex-1">
          <label className="label" htmlFor="filter-query">搜索岗位</label>
          <Input id="filter-query" value={filters.query} onChange={(event) => onChange({ ...filters, query: event.target.value })} placeholder="职位名称、公司或 JD 关键词" />
        </div>
        <div className="w-40">
          <label className="label" htmlFor="filter-city">城市</label>
          <Input id="filter-city" value={filters.city} onChange={(event) => onChange({ ...filters, city: event.target.value })} placeholder="如 上海" />
        </div>
        <div className="w-48">
          <label className="label" htmlFor="filter-source">来源</label>
          <select id="filter-source" className="field" value={filters.source} onChange={(event) => onChange({ ...filters, source: event.target.value })}>
            <option value="">全部来源</option>
            <option value="manual">手动导入</option>
            <option value="browser-assisted">本机辅助导入</option>
            <option value="public-api">公开数据源</option>
          </select>
        </div>
        <div className="w-36">
          <label className="label" htmlFor="filter-salary">最低薪资 K</label>
          <Input id="filter-salary" type="number" min="0" value={filters.salaryMin} onChange={(event) => onChange({ ...filters, salaryMin: event.target.value })} placeholder="如 20" />
        </div>
        <Button variant={filters.watched ? 'primary' : 'secondary'} onClick={() => onChange({ ...filters, watched: !filters.watched })}>
          {filters.watched ? '只看收藏' : '全部岗位'}
        </Button>
        <Button variant="ghost" onClick={onReset}>重置</Button>
      </div>
    </section>
  )
}
