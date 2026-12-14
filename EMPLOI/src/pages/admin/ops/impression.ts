// Documents imprimables (PDF via « Enregistrer en PDF » du navigateur), aux couleurs d'Agence Elite.

const STYLE = `
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font-family: Inter, Arial, sans-serif; color: #141416; font-size: 12.5px; line-height: 1.5; margin: 0; }
  .entete { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #fb0000; padding-bottom: 10px; margin-bottom: 18px; }
  .entete img { height: 42px; }
  .entete .t { text-align: right; font-weight: 800; font-size: 15px; letter-spacing: .04em; }
  .entete .t small { display: block; font-weight: 500; font-size: 11px; color: #555; letter-spacing: 0; }
  h1 { font-size: 22px; margin: 0 0 2px; } h2 { font-size: 14px; margin: 18px 0 6px; padding-bottom: 3px; border-bottom: 1px solid #ddd; text-transform: uppercase; letter-spacing: .05em; color: #b00000; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0; } th, td { text-align: left; padding: 5px 8px; border: 1px solid #e5e5e5; vertical-align: top; }
  th { background: #f6f6f7; width: 38%; font-weight: 600; }
  .pastilles span { display: inline-block; border: 1px solid #ddd; border-radius: 999px; padding: 1px 8px; margin: 2px 3px 2px 0; font-size: 11px; }
  .barre { height: 7px; background: #eee; border-radius: 4px; overflow: hidden; } .barre i { display: block; height: 100%; background: #d90000; }
  .page { page-break-after: always; } .page:last-child { page-break-after: auto; }
  .avis { background: #fff1f1; border-left: 4px solid #fb0000; padding: 8px 12px; border-radius: 4px; }
  .alerte { background: #fff7e6; padding: 8px 12px; border-radius: 4px; }
  .signatures { display: flex; justify-content: space-between; margin-top: 50px; } .signatures div { width: 30%; border-top: 1px solid #999; padding-top: 6px; text-align: center; font-size: 11px; }
  .pied { margin-top: 24px; font-size: 10px; color: #777; text-align: center; }
  .kpi { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; } .kpi div { border: 1px solid #e5e5e5; border-radius: 8px; padding: 8px; } .kpi b { display: block; font-size: 20px; }
`

export const entete = (titre: string, sousTitre = '') => `<div class="entete"><img src="${window.location.origin}${import.meta.env.BASE_URL}logo-agence-elite.png" alt="Agence Elite" /><div class="t">${titre}<small>${sousTitre || `Elite Emploi · ${new Date().toLocaleDateString('fr-FR')}`}</small></div></div>`

export const piedPage = '<div class="pied">Agence Elite, enseigne de GROUPE 7M SERVICES SARL · Pointe-Noire, Congo · +242 05 522 29 68 · Document confidentiel</div>'

export const echapper = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** Ouvre le document dans un nouvel onglet et lance l'impression (choisir « Enregistrer en PDF »). */
export function imprimer(titre: string, corps: string | Promise<string>) {
  const w = window.open('', '_blank')
  if (!w) return alert('Autorisez les fenêtres pour ce site afin d’imprimer.')
  if (typeof corps !== 'string') {
    w.document.write('<p style="font-family:sans-serif;padding:2rem">Préparation du document…</p>')
    corps.then((c) => { w.document.open(); ecrire(w, titre, c) })
    return
  }
  ecrire(w, titre, corps)
}

function ecrire(w: Window, titre: string, corps: string) {
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${echapper(titre)}</title><style>${STYLE}</style></head><body>${corps}${piedPage}</body></html>`)
  w.document.close()
  w.onload = () => setTimeout(() => w.print(), 300)
}

export const STYLE_IMPRESSION = STYLE
