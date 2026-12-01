import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Search } from 'lucide-react'
import { groups, modules } from '@/app/navigation'
import { Badge, Card, EmptyState } from '@/components/ui/display'
import { Input, Select } from '@/components/ui/controls'
import { Pagination, Table } from '@/components/ui/table'

const size = 4
export function ModuleDirectory() {
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const [page, setPage] = useState(1)
  const matches = modules.filter(
    (m) =>
      m.to !== '/' &&
      (!group || m.group === group) &&
      m.title.toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <section className="directory" aria-labelledby="directory-title">
      <div className="directory-head">
        <h2 id="directory-title">Module directory</h2>
        <div className="filters">
          <div className="search">
            <Search size={15} />
            <Input
              label="Search modules"
              placeholder="Search modules"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
            />
          </div>
          <Select
            label="Navigation group"
            value={group}
            onChange={(e) => {
              setGroup(e.target.value)
              setPage(1)
            }}
          >
            <option value="">All groups</option>
            {groups.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </Select>
        </div>
      </div>
      <Card>
        {matches.length === 0 ? (
          <EmptyState title="No matching modules">
            <p>Try another name or group.</p>
          </EmptyState>
        ) : (
          <>
            <Table label="Workspace modules">
              <thead>
                <tr>
                  <th scope="col">Module</th>
                  <th className="group-col" scope="col">
                    Group
                  </th>
                  <th scope="col">Availability</th>
                </tr>
              </thead>
              <tbody>
                {matches
                  .slice((page - 1) * size, page * size)
                  .map(({ to, title, group, icon: Icon }) => (
                    <tr key={to}>
                      <th scope="row">
                        <Link to={to}>
                          <span className={'tile tile-' + title.toLowerCase()}>
                            <Icon size={17} />
                          </span>
                          {title}
                        </Link>
                      </th>
                      <td className="group-col">{group}</td>
                      <td>
                        <div className="availability">
                          <Badge>
                            {to === '/devices' || to === '/discovery'
                              ? 'Available'
                              : 'Coming Soon'}
                          </Badge>
                          <ChevronRight aria-hidden="true" size={14} />
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </Table>
            <div className="table-foot">
              <span>
                {(page - 1) * size + 1}–{Math.min(page * size, matches.length)}{' '}
                of {matches.length} modules
              </span>
              <Pagination
                page={page}
                pages={Math.ceil(matches.length / size)}
                onChange={setPage}
              />
            </div>
          </>
        )}
      </Card>
    </section>
  )
}
