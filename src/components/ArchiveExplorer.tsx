import { useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { CollectionEntry } from 'astro:content'
import styles from './ArchiveExplorer.module.css'

type Post = CollectionEntry<'posts'>
type GroupBy = 'year' | 'category'

const modes = [
  { id: 'year', label: '按年份' },
  { id: 'category', label: '按分类' },
] as const
const yearFormat = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Shanghai' })
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
})

const center = 180
const outerRadius = 164
const innerRadius = 84

function point(radius: number, angle: number) {
  const radians = (angle * Math.PI) / 180
  return [center + radius * Math.cos(radians), center + radius * Math.sin(radians)] as const
}

function sectorPath(start: number, end: number) {
  const largeArc = end - start > 180 ? 1 : 0
  const bevel = Math.min(2.1, (end - start) / 9)
  return [
    'M',
    ...point(outerRadius, start + bevel),
    'A',
    outerRadius,
    outerRadius,
    0,
    largeArc,
    1,
    ...point(outerRadius, end - bevel),
    'L',
    ...point(outerRadius - 4, end),
    'L',
    ...point(innerRadius + 3, end - bevel),
    'L',
    ...point(innerRadius, end - bevel * 2),
    'A',
    innerRadius,
    innerRadius,
    0,
    largeArc,
    0,
    ...point(innerRadius, start + bevel * 2),
    'L',
    ...point(innerRadius + 3, start + bevel),
    'L',
    ...point(outerRadius - 4, start),
    'Z',
  ].join(' ')
}

function groupPosts(posts: Post[], mode: GroupBy) {
  const groups = new Map<string, Post[]>()

  for (const post of posts) {
    const label =
      mode === 'year' ? yearFormat.format(post.data.date) : post.data.category?.trim() || '未分类'
    const group = groups.get(label)
    if (group) group.push(post)
    else groups.set(label, [post])
  }

  return Array.from(groups, ([label, entries]) => ({ label, entries }))
}

export function ArchiveExplorer({ posts, children }: { posts: Post[]; children: ReactNode }) {
  const [mode, setMode] = useState<GroupBy>('category')
  const [selection, setSelection] = useState<string | null>(null)
  const [paused, setPaused] = useState(false)
  const groups = groupPosts(posts, mode)
  const selected = groups.find(({ label }) => label === selection)
  const angle = 360 / Math.max(groups.length, 1)
  const gap = Math.min(1.1, angle / 12)
  const panelId = useId()
  const headingId = useId()
  const waterfall = useRef<HTMLDivElement>(null)
  const wheel = useRef<HTMLDivElement>(null)
  const rotation = useRef(0)
  const angleBeforeOpening = useRef<number | null>(null)
  const dismissButton = useRef<HTMLButtonElement>(null)
  const destination = useRef<number | null>(null)
  const hovering = useRef(false)
  const keyboardFocus = useRef(false)
  const paintId = useId().replace(/[^a-zA-Z0-9_-]/g, '')

  function turnTo(target: number) {
    const delta = ((((target - rotation.current + 540) % 360) + 360) % 360) - 180
    destination.current = rotation.current + delta
  }

  function faceGroup(index: number) {
    turnTo(-index * angle)
  }

  function openGroup(index: number) {
    angleBeforeOpening.current ??= rotation.current
    if (groups.length > 1) faceGroup(index)
    setSelection(groups[index].label)
  }

  function closeGroup() {
    const sector = wheel.current?.querySelector<SVGGElement>('[aria-expanded="true"]')
    sector?.focus({ preventScroll: true })
    if (angleBeforeOpening.current !== null) turnTo(angleBeforeOpening.current)
    angleBeforeOpening.current = null
    setSelection(null)
  }

  useEffect(() => {
    if (selection !== null) dismissButton.current?.focus({ preventScroll: true })
  }, [selection])

  useEffect(() => {
    if (!wheel.current) return
    const element = wheel.current
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let last = 0

    function turn(now: number) {
      const dt = last ? Math.min(now - last, 50) : 0
      last = now
      const previous = rotation.current
      if (destination.current !== null) {
        const distance = destination.current - previous
        if (reduced.matches || Math.abs(distance) < 0.06) {
          rotation.current = destination.current
          destination.current = null
        } else {
          rotation.current += distance * (1 - Math.exp(-dt / 145))
        }
      } else if (
        !selection &&
        !paused &&
        !hovering.current &&
        !keyboardFocus.current &&
        !reduced.matches
      ) {
        rotation.current = (previous + dt * 0.006) % 360
      }
      if (rotation.current !== previous) {
        element.style.setProperty('--wheel-angle', rotation.current + 'deg')
      }
      frame = requestAnimationFrame(turn)
    }
    frame = requestAnimationFrame(turn)
    return () => cancelAnimationFrame(frame)
  }, [selection, paused, posts.length])

  useEffect(() => {
    const viewport = waterfall.current
    if (!viewport || paused) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let timer: number
    let direction = 1

    function startFlow() {
      window.clearInterval(timer)
      if (reducedMotion.matches || !viewport) return

      timer = window.setInterval(() => {
        if (document.hidden || viewport.matches(':hover, :focus-within')) return

        const limit = viewport.scrollHeight - viewport.clientHeight
        if (limit <= 0) return
        if (viewport.scrollTop >= limit - 1) direction = -1
        else if (viewport.scrollTop <= 0) direction = 1

        viewport.scrollTop += direction
      }, 48)
    }

    startFlow()
    reducedMotion.addEventListener('change', startFlow)
    return () => {
      window.clearInterval(timer)
      reducedMotion.removeEventListener('change', startFlow)
    }
  }, [selected?.label, mode, paused])

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
      <div>
        {children}
        {posts.length > 0 && (
          <fieldset className="mt-8">
            <legend className="mb-3 text-sm font-medium text-secondary">浏览方式</legend>
            <div className="inline-flex gap-1 rounded-full border border-primary bg-secondary p-1">
              {modes.map(({ id, label }) => (
                <label key={id} className="cursor-pointer">
                  <input
                    className="peer sr-only"
                    type="radio"
                    name={panelId}
                    checked={mode === id}
                    onChange={() => {
                      setMode(id)
                      angleBeforeOpening.current = null
                      setSelection(null)
                      faceGroup(0)
                    }}
                  />
                  <span className="block rounded-full px-4 py-2 text-sm transition-colors hover:bg-accent/10 peer-checked:bg-accent/15 peer-checked:font-semibold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                    {label}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </div>

      {posts.length > 0 && (
        <section
          className={styles.panel}
          data-paused={paused}
          data-open={Boolean(selected)}
          aria-label="归档轮盘"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && selected) {
              event.preventDefault()
              closeGroup()
            }
          }}
        >
          <div className={styles.controls}>
            <button
              className={styles.motion}
              type="button"
              aria-pressed={paused}
              aria-label="暂停动画"
              onClick={() => setPaused(!paused)}
            >
              <span aria-hidden="true">{paused ? '继续动画' : '暂停动画'}</span>
            </button>
            {groups.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  if (selected) {
                    openGroup((groups.indexOf(selected) + 1) % groups.length)
                    return
                  }
                  const current = Math.round(-(destination.current ?? rotation.current) / angle)
                  faceGroup(current + 1)
                }}
              >
                转一格
              </button>
            )}
          </div>
          <div
            className={styles.wheel}
            ref={wheel}
            onPointerLeave={() => {
              hovering.current = false
            }}
          >
            <svg viewBox="0 0 360 360" className={styles.dial} aria-label="选择一个归档分组">
              <defs>
                {['jade', 'sand', 'mist', 'hub'].map((tone) => (
                  <linearGradient
                    key={tone}
                    id={`${paintId}-${tone}`}
                    data-tone={tone}
                    x1="0"
                    y1="0"
                    x2="0.82"
                    y2="1"
                  >
                    <stop offset="0%" className={styles.lightStop} />
                    <stop offset="52%" className={styles.midStop} />
                    <stop offset="100%" className={styles.shadeStop} />
                  </linearGradient>
                ))}
                <pattern id={`${paintId}-grain`} patternUnits="userSpaceOnUse" width="4" height="4">
                  <path d="M0 3.8 3.8 0" stroke="currentColor" opacity=".11" strokeWidth=".22" />
                </pattern>
              </defs>
              <circle cx={center} cy={center} r="173" className={styles.outerRing} />
              <circle cx={center} cy={center} r="168" className={styles.guideRing} />
              <g className={styles.castShadow}>
                <g className={styles.rotor} key={mode}>
                  {groups.map(({ label, entries }, index) => {
                    const middle = index * angle - 180
                    const [x, y] = point(122, middle)
                    const labelLimit = Math.min(8, Math.max(3, Math.floor(angle / 8)))
                    const characters = Array.from(label)
                    const displayLabel =
                      characters.length > labelLimit
                        ? characters.slice(0, labelLimit).join('') + '…'
                        : label
                    const toggle = () => {
                      if (selection === label) closeGroup()
                      else openGroup(index)
                    }
                    const toneNames = ['jade', 'sand', 'mist']
                    const start = groups.length === 1 ? -135 : middle - angle / 2
                    const face = sectorPath(start + gap, start + angle - gap)

                    return (
                      <g
                        key={label}
                        className={styles.sector}
                        tabIndex={0}
                        role="button"
                        aria-label={`${label}，${entries.length} 篇文章`}
                        aria-expanded={selection === label}
                        aria-controls={panelId}
                        onClick={toggle}
                        onPointerEnter={(event) => {
                          hovering.current = event.pointerType !== 'touch'
                        }}
                        onPointerLeave={() => {
                          hovering.current = false
                        }}
                        onFocus={(event) => {
                          if (event.currentTarget.matches(':focus-visible')) {
                            keyboardFocus.current = true
                            faceGroup(index)
                          }
                        }}
                        onBlur={() => {
                          keyboardFocus.current = false
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            if (!event.repeat) toggle()
                          }
                        }}
                      >
                        <title>{label}</title>
                        <g className={styles.blade}>
                          <path d={face} className={styles.sidewall} transform="translate(0 2.6)" />
                          <path
                            d={face}
                            className={styles.face}
                            fill={`url(#${paintId}-${toneNames[index % 3]})`}
                          />
                          <path d={face} className={styles.grain} fill={`url(#${paintId}-grain)`} />
                        </g>
                        {groups.length > 1 && (
                          <g
                            transform={`translate(${x} ${y})`}
                            pointerEvents="none"
                            aria-hidden="true"
                          >
                            <g className={styles.sectorText}>
                              <text y="-4" className={styles.sectorLabel}>
                                {displayLabel}
                              </text>
                              <text y="10" className={styles.sectorCount}>
                                {entries.length} 篇
                              </text>
                            </g>
                          </g>
                        )}
                      </g>
                    )
                  })}
                </g>
              </g>
              {groups.length === 1 && (
                <g className={styles.fixedLabel} aria-hidden="true">
                  <text x="57" y="178" className={styles.sectorLabel}>
                    {groups[0].label}
                  </text>
                  <text x="57" y="190" className={styles.sectorCount}>
                    {posts.length} 篇
                  </text>
                </g>
              )}
              <g className={styles.centerpiece} aria-hidden="true">
                <circle
                  cx={center}
                  cy={center}
                  r="77"
                  fill={`url(#${paintId}-hub)`}
                  className={styles.hub}
                />
                <circle cx={center} cy={center} r="72" className={styles.hubEdge} />
                <path d="M117 180h6m-2 -2 2 2-2 2" className={styles.pointer} />
                <text x={center - 36} y={center} className={styles.hubLabel}>
                  {mode === 'year' ? '年份' : '分类'}
                </text>
              </g>
            </svg>
          </div>

          <div id={panelId} className={styles.resultsPosition} hidden={!selected}>
            {selected && (
              <div className={styles.results} key={`${mode}:${selected.label}`}>
                <div className="mb-2 flex items-center gap-2">
                  <h2 id={headingId} className="flex items-baseline gap-2 text-lg font-bold">
                    {selected.label}
                    <span className="text-xs font-normal text-secondary">
                      {selected.entries.length} 篇
                    </span>
                  </h2>
                  <button
                    type="button"
                    className={styles.dismiss}
                    aria-label="收起文章"
                    ref={dismissButton}
                    onClick={closeGroup}
                  >
                    ×
                  </button>
                </div>
                <div
                  ref={waterfall}
                  className={styles.waterfall}
                  role="region"
                  aria-labelledby={headingId}
                >
                  <ul className={styles.stack}>
                    {selected.entries.map((post, index) => (
                      <li key={post.id} style={{ '--card-order': index % 5 } as CSSProperties}>
                        <a href={`/posts/${post.id}`} className={styles.card}>
                          <time
                            className="text-xs text-secondary"
                            dateTime={post.data.date.toISOString()}
                          >
                            {dateFormat.format(post.data.date)}
                          </time>
                          <span className={styles.cardTitle}>{post.data.title}</span>
                          <i
                            className="iconfont icon-arrow-right text-secondary"
                            aria-hidden="true"
                          />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
