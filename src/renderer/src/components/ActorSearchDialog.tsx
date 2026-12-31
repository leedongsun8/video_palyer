import { useEffect, useState } from 'react'
import { ageOnDate, type ActorProfile } from '@shared/actorSearch'
import { productCodeFromName } from '@shared/productCode'
import { useT, type TFunction } from '../lib/i18n'

interface Props {
  name: string
  onClose: () => void
}

function actorName(actor: ActorProfile): string {
  return [actor.nameKo, actor.nameJa, actor.nameEn].filter(Boolean).join(' / ')
}

function shortName(actor: ActorProfile): string {
  return actor.nameKo || actor.nameJa || actor.nameEn
}

function releaseLine(
  released: string,
  actors: ActorProfile[],
  t: TFunction
): string {
  const ages = actors
    .map((actor) => {
      const age = ageOnDate(actor.birth, released)
      if (age == null) return ''
      const label = t('actorSearchAge', { age: String(age) })
      return actors.length > 1 ? `${shortName(actor)} ${label}` : label
    })
    .filter(Boolean)
  return ages.length ? `${released} (${ages.join(', ')})` : released
}

/** 품번으로 공개 작품 페이지의 배우를 찾고, 로그인 없이 보이는 배우 정보를 보여 준다 */
export function ActorSearchDialog({ name, onClose }: Props) {
  const t = useT()
  const code = productCodeFromName(name)
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'failed' | 'missing'>(code ? 'loading' : 'idle')
  const [actors, setActors] = useState<ActorProfile[]>([])
  const [released, setReleased] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' && e.key !== 'Enter') return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  useEffect(() => {
    if (!code) return
    let closed = false
    setStatus('loading')
    void window.api.searchActors(code).then((result) => {
      if (closed) return
      if (!result.ok) {
        setStatus(result.reason === 'failed' ? 'failed' : 'missing')
        return
      }
      setActors(result.actors)
      setReleased(result.released)
      setStatus('done')
    })
    return () => {
      closed = true
    }
  }, [code])

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal actor-search-dialog" role="dialog" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{t('actorSearch')}</h2>
        </div>
        <p className="actor-search-hint">{t('actorSearchHint')}</p>
        <p className="actor-search-code">{code ? t('actorSearchCode', { code }) : t('actorSearchNoCode')}</p>
        {status === 'loading' && <p className="actor-search-status">{t('actorSearchLoading')}</p>}
        {status === 'failed' && <p className="actor-search-status">{t('actorSearchFailed')}</p>}
        {status === 'missing' && <p className="actor-search-status">{t('actorSearchNotFound')}</p>}
        {status === 'done' && released && (
          <dl className="actor-search-work">
            <div>
              <dt>{t('actorSearchReleased')}</dt>
              <dd>{releaseLine(released, actors, t)}</dd>
            </div>
          </dl>
        )}
        {status === 'done' &&
          actors.map((actor) => (
            <dl className="actor-search-profile" key={`${actor.nameJa}-${actor.nameKo}`}>
              <div>
                <dt>{t('actorSearchActor')}</dt>
                <dd>{actorName(actor)}</dd>
              </div>
              {actor.birth && (
                <div>
                  <dt>{t('actorSearchBirth')}</dt>
                  <dd>{actor.birth}</dd>
                </div>
              )}
              {actor.height && (
                <div>
                  <dt>{t('actorSearchHeight')}</dt>
                  <dd>{actor.height}</dd>
                </div>
              )}
              {actor.size && (
                <div>
                  <dt>{t('actorSearchSize')}</dt>
                  <dd>{actor.size}</dd>
                </div>
              )}
              {actor.cup && (
                <div>
                  <dt>{t('actorSearchCup')}</dt>
                  <dd>{actor.cup}</dd>
                </div>
              )}
              {actor.debut && (
                <div>
                  <dt>{t('actorSearchDebut')}</dt>
                  <dd>{actor.debut}</dd>
                </div>
              )}
            </dl>
          ))}
        <div className="dialog-actions">
          <button className="text-btn primary" onClick={onClose} autoFocus>
            {t('close')} <kbd>Enter</kbd>
          </button>
        </div>
      </div>
    </div>
  )
}
