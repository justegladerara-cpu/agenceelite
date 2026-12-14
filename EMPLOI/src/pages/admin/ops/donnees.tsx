// Données partagées par tous les écrans recruteur : chargées une fois, rechargées après chaque action.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase, messageErreur } from '../../../lib/supabase'
import { useApp } from '../../../lib/contexte'
import type { Pays } from '../../../lib/donnees'

export type Etape = { code: string; libelle: string; libelle_candidat: string; phase: Phase; ordre: number; couleur: string; delai_alerte_jours: number | null; types: string[]; actif: boolean }
export type Phase = 'inscription' | 'evaluation' | 'dossier' | 'client' | 'recrutement' | 'integration' | 'clos'
export type CandidatOps = {
  id: string; nom: string; email: string; telephone: string | null; ville: string | null; pays: Pays | null; inscrit_le: string
  titre: string | null; metier: string | null; competences: string[]; langues: string[]; experience_annees: number | null; niveau_etudes: string | null; formations: string | null
  disponible: boolean; disponible_le: string | null; cv_chemin: string | null; cv_nom: string | null; consentement: boolean; visible_recruteurs: boolean
  etape: string; etape_le: string; responsable_id: string | null; type_recrutement: string; source: string | null
  completion: number; tests: { test_id: string; titre: string; pourcentage: number; reussi: boolean }[]; moyenne_tests: number | null
  nb_candidatures: number; nb_presentations: number; presentations_actives: number; pieces_manquantes: number; pieces_a_verifier: number
  campagnes: string[]; taches_ouvertes: number; prochain_entretien: string | null; doublon: boolean
}
export type Entreprise = { id: string; nom: string; secteur: string | null; pays: Pays | null; ville: string | null; site_web: string | null; description: string | null; statut: string; cree_le: string; proprietaire_id: string | null }
export type Fiche = { entreprise_id: string; raison_sociale: string | null; telephone: string | null; email: string | null; adresse: string | null; rccm: string | null; niu: string | null; relation: string; responsable_id: string | null; notes: string | null }
export type Besoin = {
  id: string; entreprise_id: string; poste: string; metier: string | null; nombre: number; competences: string[]; experience_min: number | null; niveau_etudes: string | null
  ville: string | null; pays: Pays | null; contrat: string | null; type_recrutement: string; date_souhaitee: string | null; salaire_min: number | null; salaire_max: number | null
  devise: 'XAF' | 'EUR'; description: string | null; statut: string; priorite: string; responsable_id: string | null; offre_id: string | null; cree_le: string
}
export type Campagne = { id: string; nom: string; description: string | null; entreprise_id: string | null; besoin_id: string | null; statut: string; debut: string | null; fin: string | null; responsable_id: string | null }
export type Presentation = {
  id: string; candidat_id: string; entreprise_id: string; besoin_id: string | null; statut: string; champs: Record<string, boolean>; avis: string | null
  reponse_commentaire: string | null; jeton: string; envoyee_le: string | null; consultee_le: string | null; reponse_le: string | null; cree_le: string
}
export type Entretien = {
  id: string; candidat_id: string; entreprise_id: string | null; besoin_id: string | null; debut: string; duree_minutes: number; mode: string; lieu: string | null
  statut: string; avis: string | null; compte_rendu: string | null; responsable_id: string | null
}
export type Dossier = {
  id: string; candidat_id: string; entreprise_id: string | null; besoin_id: string | null; presentation_id: string | null; poste: string | null; contrat: string | null
  salaire: number | null; devise: 'XAF' | 'EUR'; date_prise_fonction: string | null; fin_essai: string | null; statut: string; signature: string
  responsable_id: string | null; notes: string | null; cree_le: string; maj_le: string
}
export type Piece = { id: string; candidat_id: string; dossier_id: string | null; type_code: string; statut: string; chemin: string | null; nom_fichier: string | null; commentaire: string | null; demandee_le: string; deposee_le: string | null }
export type TypeDocument = { code: string; libelle: string; aide: string | null; obligatoire: boolean; ordre: number; actif: boolean }
export type Tache = {
  id: string; titre: string; details: string | null; type: string; priorite: string; echeance: string | null; statut: string; candidat_id: string | null
  entreprise_id: string | null; besoin_id: string | null; dossier_id: string | null; responsable_id: string | null; origine: string; cree_le: string
}
export type Automatisation = { code: string; libelle: string; description: string; actif: boolean; ordre: number }
export type Responsable = { id: string; nom: string }

type Ops = {
  pret: boolean
  candidats: CandidatOps[]; etapes: Etape[]; entreprises: Entreprise[]; fiches: Record<string, Fiche>; besoins: Besoin[]; campagnes: Campagne[]
  presentations: Presentation[]; entretiens: Entretien[]; dossiers: Dossier[]; pieces: Piece[]; typesDocuments: TypeDocument[]; taches: Tache[]
  automatisations: Automatisation[]; responsables: Responsable[]; reglages: Record<string, unknown>
  /** Recharge tout (après une action). */
  recharger: () => Promise<void>
  // Accès rapides
  candidat: (id: string | null | undefined) => CandidatOps | undefined
  entreprise: (id: string | null | undefined) => Entreprise | undefined
  etape: (code: string) => Etape | undefined
  besoin: (id: string | null | undefined) => Besoin | undefined
  responsable: (id: string | null | undefined) => Responsable | undefined
  /** Exécute une fonction du serveur, affiche l'erreur, recharge. */
  rpc: <T = unknown>(nom: string, args?: Record<string, unknown>, succes?: string) => Promise<T | null>
  /** Ouvre la fiche d'un candidat ou d'une entreprise depuis n'importe quel écran. */
  ouvrirCandidat: (id: string | null) => void
  ouvertCandidat: string | null
  ouvrirEntreprise: (id: string | null) => void
  ouverteEntreprise: string | null
}
const Ctx = createContext<Ops | null>(null)
export const useOps = () => useContext(Ctx)!

const vide: Omit<Ops, 'recharger' | 'candidat' | 'entreprise' | 'etape' | 'besoin' | 'responsable' | 'rpc' | 'ouvrirCandidat' | 'ouvertCandidat' | 'ouvrirEntreprise' | 'ouverteEntreprise'> = {
  pret: false, candidats: [], etapes: [], entreprises: [], fiches: {}, besoins: [], campagnes: [], presentations: [], entretiens: [], dossiers: [], pieces: [],
  typesDocuments: [], taches: [], automatisations: [], responsables: [], reglages: {},
}

export function FournisseurOps({ children }: { children: ReactNode }) {
  const { toast } = useApp()
  const [d, setD] = useState(vide)
  const [ouvertCandidat, ouvrirCandidat] = useState<string | null>(null)
  const [ouverteEntreprise, ouvrirEntreprise] = useState<string | null>(null)

  const recharger = useCallback(async () => {
    const r = await Promise.all([
      supabase.rpc('emploi_admin_candidats'),
      supabase.from('emploi_etapes').select('*').order('ordre'),
      supabase.from('emploi_entreprises').select('*').order('nom'),
      supabase.from('emploi_clients_fiches').select('*'),
      supabase.from('emploi_besoins').select('*').order('cree_le', { ascending: false }),
      supabase.from('emploi_campagnes').select('*').order('cree_le', { ascending: false }),
      supabase.from('emploi_presentations').select('*').order('cree_le', { ascending: false }),
      supabase.from('emploi_entretiens').select('*').order('debut'),
      supabase.from('emploi_dossiers').select('*').order('cree_le', { ascending: false }),
      supabase.from('emploi_pieces').select('*').order('demandee_le'),
      supabase.from('emploi_types_documents').select('*').order('ordre'),
      supabase.from('emploi_taches').select('*').neq('statut', 'annulee').order('echeance', { ascending: true, nullsFirst: false }).limit(2000),
      supabase.from('emploi_automatisations').select('*').order('ordre'),
      supabase.rpc('emploi_admin_responsables'),
      supabase.from('emploi_reglages').select('*'),
    ])
    const erreur = r.find((x) => x.error)?.error
    if (erreur) {
      toast(/does not exist|schema cache|Could not find/i.test(erreur.message)
        ? 'Les nouveautés ne sont pas encore activées dans la base de données (migration 005 à appliquer).'
        : messageErreur(erreur), 'erreur')
    }
    const [cand, et, ent, fi, be, ca, pr, en, dos, pi, td, ta, au, re, rg] = r.map((x) => (x.data ?? []) as unknown[])
    setD({
      pret: true,
      candidats: cand as CandidatOps[], etapes: et as Etape[], entreprises: ent as Entreprise[],
      fiches: Object.fromEntries((fi as Fiche[]).map((f) => [f.entreprise_id, f])), besoins: be as Besoin[], campagnes: ca as Campagne[],
      presentations: pr as Presentation[], entretiens: en as Entretien[], dossiers: dos as Dossier[], pieces: pi as Piece[], typesDocuments: td as TypeDocument[],
      taches: ta as Tache[], automatisations: au as Automatisation[], responsables: re as Responsable[],
      reglages: Object.fromEntries((rg as { cle: string; valeur: unknown }[]).map((x) => [x.cle, x.valeur])),
    })
  }, [toast])

  useEffect(() => { recharger() }, [recharger])

  const valeur = useMemo<Ops>(() => {
    const parId = <T extends { id: string }>(l: T[]) => { const m = new Map(l.map((x) => [x.id, x])); return (id: string | null | undefined) => (id ? m.get(id) : undefined) }
    const etapes = new Map(d.etapes.map((e) => [e.code, e]))
    return {
      ...d, recharger, ouvrirCandidat, ouvertCandidat, ouvrirEntreprise, ouverteEntreprise,
      candidat: parId(d.candidats), entreprise: parId(d.entreprises), besoin: parId(d.besoins), responsable: parId(d.responsables),
      etape: (code) => etapes.get(code),
      rpc: async (nom, args, succes) => {
        const { data, error } = await supabase.rpc(nom, args ?? {})
        if (error) { toast(messageErreur(error), 'erreur'); return null }
        if (succes) toast(succes)
        await recharger()
        return data as never
      },
    }
  }, [d, recharger, ouvertCandidat, ouverteEntreprise, toast])

  return <Ctx.Provider value={valeur}>{children}</Ctx.Provider>
}

// ───────── Libellés simples ─────────

export const PHASES: { code: Phase; libelle: string }[] = [
  { code: 'inscription', libelle: 'Inscription' }, { code: 'evaluation', libelle: 'Évaluation' }, { code: 'dossier', libelle: 'Dossier' },
  { code: 'client', libelle: 'Chez le client' }, { code: 'recrutement', libelle: 'Recrutement' }, { code: 'integration', libelle: 'Intégration' }, { code: 'clos', libelle: 'Clôturé' },
]

export const STATUTS_PRESENTATION: Record<string, { label: string; couleur: string }> = {
  preparation: { label: 'En préparation', couleur: 'slate' }, envoyee: { label: 'Envoyée', couleur: 'sky' }, consultee: { label: 'Vue par le client', couleur: 'indigo' },
  attente: { label: 'Attente de réponse', couleur: 'amber' }, acceptee: { label: 'Acceptée', couleur: 'emerald' }, refusee: { label: 'Refusée', couleur: 'rose' },
  entretien_demande: { label: 'Entretien demandé', couleur: 'violet' },
}
export const STATUTS_BESOIN: Record<string, { label: string; couleur: string }> = {
  ouvert: { label: 'Ouvert', couleur: 'sky' }, en_cours: { label: 'En cours', couleur: 'amber' }, suspendu: { label: 'En pause', couleur: 'slate' },
  pourvu: { label: 'Pourvu', couleur: 'emerald' }, annule: { label: 'Annulé', couleur: 'rose' },
}
export const STATUTS_DOSSIER: Record<string, { label: string; couleur: string }> = {
  preparation: { label: 'En préparation', couleur: 'sky' }, attente_documents: { label: 'Documents attendus', couleur: 'amber' }, verification: { label: 'Vérification', couleur: 'indigo' },
  valide: { label: 'Validé', couleur: 'emerald' }, contrat_preparation: { label: 'Contrat en préparation', couleur: 'teal' }, contrat_envoye: { label: 'Contrat envoyé', couleur: 'teal' },
  contrat_signe: { label: 'Contrat signé', couleur: 'emerald' }, integre: { label: 'Intégré', couleur: 'emerald' }, essai: { label: 'Période d’essai', couleur: 'lime' },
  actif: { label: 'En poste', couleur: 'emerald' }, clos: { label: 'Clôturé', couleur: 'slate' },
}
export const SIGNATURES: Record<string, string> = { a_preparer: 'Contrat à préparer', envoye: 'Envoyé pour signature', signe: 'Signé', non_requis: 'Pas de signature' }
export const STATUTS_PIECE: Record<string, { label: string; couleur: string }> = {
  demandee: { label: 'Demandée', couleur: 'amber' }, deposee: { label: 'À vérifier', couleur: 'sky' }, verifiee: { label: 'Vérifiée', couleur: 'emerald' }, refusee: { label: 'Refusée', couleur: 'rose' },
}
export const STATUTS_ENTRETIEN: Record<string, { label: string; couleur: string }> = {
  prevu: { label: 'Prévu', couleur: 'sky' }, fait: { label: 'Fait', couleur: 'emerald' }, annule: { label: 'Annulé', couleur: 'slate' }, absent: { label: 'Absent', couleur: 'rose' },
}
export const MODES_ENTRETIEN: Record<string, string> = { presentiel: 'Sur place', telephone: 'Téléphone', visio: 'Appel vidéo' }
export const PRIORITES: Record<string, { label: string; couleur: string }> = { basse: { label: 'Basse', couleur: 'slate' }, normale: { label: 'Normale', couleur: 'sky' }, haute: { label: 'Urgente', couleur: 'rose' } }
export const TYPES_ECHANGE: Record<string, string> = { appel: 'Appel', whatsapp: 'WhatsApp', email: 'E-mail', rendez_vous: 'Rendez-vous', note: 'Note' }
export const RELATIONS: Record<string, string> = { prospect: 'Prospect', client: 'Client', ancien_client: 'Ancien client' }

// ───────── Petites fonctions ─────────

export const enRetard = (c: CandidatOps, e?: Etape) =>
  !!e?.delai_alerte_jours && Date.now() - new Date(c.etape_le).getTime() > e.delai_alerte_jours * 86400000

export const joursDepuis = (d: string | null | undefined) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400000) : 0)

export function dateHeure(d: string | null | undefined) {
  if (!d) return ''
  return new Date(d).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/** Numéro au format WhatsApp (Congo par défaut quand l'indicatif manque). */
export function numeroWhatsApp(tel: string | null | undefined, pays?: string | null) {
  if (!tel) return null
  let n = tel.replace(/[^\d+]/g, '')
  if (n.startsWith('+')) n = n.slice(1)
  else if (n.startsWith('00')) n = n.slice(2)
  else if (pays === 'FR' && n.startsWith('0')) n = '33' + n.slice(1)
  else if (!n.startsWith('242') && n.length <= 9) n = '242' + n
  return n.length >= 8 ? n : null
}
export const lienWhatsApp = (tel: string | null | undefined, texte: string, pays?: string | null) => {
  const n = numeroWhatsApp(tel, pays)
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(texte)}` : null
}

/** Export CSV lisible par Excel (séparateur point-virgule, accents conservés). */
export function exporterCsv(nom: string, lignes: Record<string, unknown>[]) {
  if (lignes.length === 0) return
  const cols = Object.keys(lignes[0])
  const cel = (v: unknown) => {
    const s = v == null ? '' : Array.isArray(v) ? v.join(', ') : String(v)
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = '﻿' + [cols.join(';'), ...lignes.map((l) => cols.map((c) => cel(l[c])).join(';'))].join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = `${nom}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export const lienPresentation = (jeton: string) => `${window.location.origin}${import.meta.env.BASE_URL}presentation/${jeton}`
