// Vérifie les migrations dans une base Postgres en mémoire (PGlite), avec un faux schéma auth/storage Supabase,
// puis rejoue les parcours candidat / entreprise / admin et contrôle la sécurité.
// Usage : npm i --no-save @electric-sql/pglite && node scripts/verifier-sql.mjs
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ici = dirname(fileURLToPath(import.meta.url))
const lire = (f) => readFileSync(join(ici, '..', 'supabase', f), 'utf8')
const db = new PGlite()

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, storage, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant execute on function storage.foldername(text) to anon, authenticated;
  grant select, insert, update, delete on storage.objects to authenticated;
  alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
`)
await db.exec(lire('001_emploi_schema.sql'))
await db.exec(lire('002_emploi_tests.sql'))
await db.exec(lire('001_emploi_schema.sql')) .catch((e) => { if (!/already exists/.test(e.message)) throw e })
await db.exec(lire('002_emploi_tests.sql'))
await db.exec(lire('004_emploi_points.sql'))
await db.exec(lire('004_emploi_points.sql'))
await db.exec(lire('005_emploi_operations.sql'))
await db.exec(lire('005_emploi_operations.sql'))

let ok = 0
const verif = (cond, msg) => { if (!cond) { console.error('ÉCHEC :', msg); process.exit(1) } ok++; console.log('ok -', msg) }
const commeAdminSql = async (sql, p) => { await db.exec("reset role; select set_config('test.uid', '', false)"); return db.query(sql, p) }
const comme = async (uid, sql, p) => {
  await db.exec(`reset role; select set_config('test.uid', '${uid ?? ''}', false); set role ${uid ? 'authenticated' : 'anon'}`)
  try { return await db.query(sql, p) } finally { await db.exec('reset role') }
}
const echoue = async (uid, sql, p) => { try { await comme(uid, sql, p); return false } catch { return true } }

const ADMIN = '00000000-0000-0000-0000-00000000000a'
const CAND = '00000000-0000-0000-0000-00000000000c'
const CAND2 = '00000000-0000-0000-0000-0000000000c2'
const ENT = '00000000-0000-0000-0000-00000000000e'
const AUTRE = '00000000-0000-0000-0000-0000000000ff'

const nb = (await commeAdminSql('select count(*)::int n from public.emploi_questions')).rows[0].n
verif(nb === 130, `130 questions chargées, rejouables sans doublon (${nb})`)

// Inscriptions
await commeAdminSql(`insert into auth.users (id, email, raw_user_meta_data) values
  ('${ADMIN}', 'admin@x.fr', '{"app":"emploi","role":"candidat","nom":"Admin"}'),
  ('${CAND}', 'c@x.fr', '{"app":"emploi","role":"candidat","nom":"Awa","pays":"CG"}'),
  ('${CAND2}', 'c2@x.fr', '{"app":"emploi","role":"admin","nom":"Pirate"}'),
  ('${ENT}', 'e@x.fr', '{"app":"emploi","role":"entreprise","nom":"Chef"}'),
  ('${AUTRE}', 'crm@x.fr', '{"nom":"Utilisateur CRM"}')`)
const profils = (await commeAdminSql('select id, role from public.emploi_profils order by id')).rows
verif(profils.length === 4, 'profil créé seulement pour les comptes de la plateforme emploi')
verif(profils.find((p) => p.id === CAND2).role === 'candidat', "impossible de s'inscrire directement comme admin")
await commeAdminSql(`update public.emploi_profils set role = 'admin' where id = '${ADMIN}'`)
verif(await echoue(CAND, `update public.emploi_profils set role = 'admin' where id = '${CAND}'`), 'un candidat ne peut pas se donner le rôle admin')

// Entreprise
verif(await echoue(CAND, `insert into public.emploi_entreprises (proprietaire_id, nom) values ('${CAND}', 'X')`), 'un candidat ne peut pas créer une entreprise')
const ent = (await comme(ENT, `insert into public.emploi_entreprises (proprietaire_id, nom, statut) values ('${ENT}', 'Total Démo', 'validee') returning id, statut`)).rows[0]
verif(ent.statut === 'en_attente', "l'entreprise créée attend la validation, même si elle essaie de se valider")
verif(await echoue(ENT, `insert into public.emploi_offres (entreprise_id, titre, metier, description, pays, ville, contrat) values ('${ent.id}', 'Comptable', 'Comptabilité', 'Desc', 'CG', 'Pointe-Noire', 'cdi')`), 'une entreprise non validée ne peut pas publier')
await comme(ADMIN, `update public.emploi_entreprises set statut = 'validee' where id = '${ent.id}'`)
verif(await echoue(ENT, `insert into public.emploi_offres (entreprise_id, titre, metier, description, pays, ville, contrat, statut) values ('${ent.id}', 'Comptable', 'Comptabilité', 'Desc', 'CG', 'Pointe-Noire', 'cdi', 'publiee')`), "une entreprise ne peut pas publier elle-même")
const offre = (await comme(ENT, `insert into public.emploi_offres (entreprise_id, titre, metier, description, pays, ville, contrat) values ('${ent.id}', 'Comptable', 'Comptabilité', 'Desc', 'CG', 'Pointe-Noire', 'cdi') returning id, statut`)).rows[0]
verif(offre.statut === 'en_attente', "l'offre attend la validation de l'admin")
verif((await comme(null, 'select * from public.emploi_offres_publiees()')).rows.length === 0, "l'offre en attente n'est pas visible du public")
await comme(ADMIN, `update public.emploi_offres set statut = 'publiee' where id = '${offre.id}'`)
const test = (await commeAdminSql(`select id from public.emploi_tests where slug = 'comptabilite-base'`)).rows[0].id
await comme(ENT, `insert into public.emploi_offre_tests (offre_id, test_id) values ('${offre.id}', '${test}')`)
const pub = (await comme(null, 'select * from public.emploi_offres_publiees()')).rows
verif(pub.length === 1 && pub[0].entreprise_nom === 'Total Démo' && pub[0].tests.length === 1, "l'offre publiée est visible du public, avec son test")
await comme(ENT, `update public.emploi_offres set description = 'Nouvelle description' where id = '${offre.id}'`)
verif((await commeAdminSql(`select statut from public.emploi_offres where id = '${offre.id}'`)).rows[0].statut === 'en_attente', 'une offre publiée modifiée par l’entreprise repasse en validation')
await comme(ADMIN, `update public.emploi_offres set statut = 'publiee', confidentielle = true where id = '${offre.id}'`)
verif((await comme(null, 'select * from public.emploi_offres_publiees()')).rows[0].entreprise_nom === null, "le nom de l'entreprise est masqué pour une offre confidentielle")

// Tests
verif(await echoue(CAND, 'select * from private.emploi_bonnes_reponses'), 'un candidat ne peut pas lire les bonnes réponses')
verif(await echoue(null, 'select * from public.emploi_questions') || (await comme(null, 'select * from public.emploi_questions')).rows.length === 0, 'les questions ne sont pas visibles sans compte')
const r = (await comme(CAND, `select * from public.emploi_commencer_test('${test}')`)).rows[0]
const r2 = (await comme(CAND, `select * from public.emploi_commencer_test('${test}')`)).rows[0]
verif(r.resultat_id === r2.resultat_id, 'recommencer un test en cours reprend la même tentative (le chrono ne repart pas)')
const bonnes = (await commeAdminSql(`select q.id, b.bonne from public.emploi_questions q join private.emploi_bonnes_reponses b on b.question_id = q.id where q.test_id = '${test}' order by q.ordre`)).rows
const rep = Object.fromEntries(bonnes.map((b, i) => [b.id, i < 7 ? b.bonne : (b.bonne + 1) % 4]))
verif(await echoue(CAND2, `select * from public.emploi_soumettre_test('${r.resultat_id}', $1)`, [JSON.stringify(rep)]), "un autre candidat ne peut pas envoyer les réponses à ma place")
const note = (await comme(CAND, `select * from public.emploi_soumettre_test('${r.resultat_id}', $1)`, [JSON.stringify(rep)])).rows[0]
verif(note.score === 7 && note.total === 10 && note.pourcentage === 70 && note.reussi === true, `note calculée par le serveur : ${note.score}/${note.total}`)
verif(await echoue(CAND, `select * from public.emploi_soumettre_test('${r.resultat_id}', $1)`, [JSON.stringify(rep)]), 'impossible de renvoyer des réponses une 2e fois')
verif(await echoue(CAND, `select * from public.emploi_commencer_test('${test}')`), 'un test se repasse seulement après 30 jours')
verif(await echoue(CAND, `insert into public.emploi_resultats (test_id, candidat_id, score, total, pourcentage, reussi) values ('${test}', '${CAND}', 10, 10, 100, true)`), 'un candidat ne peut pas écrire une note lui-même')

// Candidature et envoi du CV qualifié
verif(await echoue(CAND, `insert into public.emploi_candidatures (offre_id, candidat_id, statut) values ('${offre.id}', '${CAND}', 'retenue')`), 'un candidat ne peut pas choisir le statut de sa candidature')
const cand = (await comme(CAND, `insert into public.emploi_candidatures (offre_id, candidat_id, message) values ('${offre.id}', '${CAND}', 'Bonjour') returning id`)).rows[0]
verif((await comme(ENT, 'select id from public.emploi_candidatures')).rows.length === 0, "l'entreprise ne voit pas les candidatures brutes")
verif((await comme(ENT, 'select * from public.emploi_candidats')).rows.length === 0, "l'entreprise ne voit pas les candidats non transmis")
verif(await echoue(CAND, 'select * from public.emploi_admin_candidatures()'), 'la liste admin est refusée aux candidats')
verif(await echoue(CAND, 'select note_admin from public.emploi_candidatures'), "le candidat ne lit pas la note interne d'Agence Elite")
const scC = (await comme(CAND, 'select * from public.emploi_scores()')).rows
verif(scC.length === 1 && scC[0].candidature_id === cand.id, 'le candidat voit le score de sa candidature')
verif((await comme(ENT, 'select * from public.emploi_scores()')).rows.length === 0, "l'entreprise ne voit pas les scores bruts")
verif(await echoue(null, 'select * from public.emploi_scores()'), 'les scores sont refusés aux visiteurs')
verif(await echoue(CAND, `select private.emploi_score('${cand.id}')`), 'le calcul interne du score est protégé')
const scA = (await comme(ADMIN, 'select * from public.emploi_scores()')).rows[0]
verif(scA.score === scA.detail.tests + scA.detail.profil + scA.detail.message && scA.detail.message === 0 && scA.niveau.length > 0, `score admin cohérent (${scA.score}, ${scA.niveau})`)
const liste = (await comme(ADMIN, 'select * from public.emploi_admin_candidatures()')).rows
verif(liste.length === 1 && liste[0].tests.length === 1 && liste[0].email === 'c@x.fr', "l'admin voit la candidature avec le résultat du test")
await comme(ADMIN, `update public.emploi_candidatures set statut = 'qualifiee' where id = '${cand.id}'`)
await comme(ADMIN, `insert into public.emploi_envois (candidature_id, entreprise_id) values ('${cand.id}', '${ent.id}')`)
const recus = (await comme(ENT, 'select * from public.emploi_profils_recus()')).rows
verif(recus.length === 1 && recus[0].nom === 'Awa' && Number(recus[0].prix) === 2500, "l'entreprise reçoit le profil qualifié (2 500 par CV)")
verif((await comme(ENT, 'select * from public.emploi_candidats')).rows.length === 1, "l'entreprise peut lire le candidat transmis")
await comme(ENT, `select public.emploi_decision('${recus[0].envoi_id}', 'entretien')`)
verif((await commeAdminSql('select decision_entreprise from public.emploi_envois')).rows[0].decision_entreprise === 'entretien', "l'entreprise donne sa décision")
verif(await echoue(ENT, `update public.emploi_envois set prix = 0`) || (await commeAdminSql('select prix from public.emploi_envois')).rows[0].prix > 0, "l'entreprise ne peut pas changer le prix")

// Stockage des CV
await commeAdminSql(`insert into storage.objects (bucket_id, name) values ('emploi-cv', '${CAND}/cv.pdf'), ('emploi-cv', '${CAND2}/cv.pdf'), ('site-photos', 'accueil/hero.jpg')`)
verif((await comme(CAND, `select name from storage.objects where bucket_id = 'emploi-cv'`)).rows.length === 1, 'un candidat ne voit que son propre CV')
verif((await comme(ENT, `select name from storage.objects where bucket_id = 'emploi-cv'`)).rows.map((x) => x.name).join() === `${CAND}/cv.pdf`, "l'entreprise voit seulement le CV transmis")
verif((await comme(ADMIN, `select name from storage.objects where bucket_id = 'emploi-cv'`)).rows.length === 2, "l'admin voit tous les CV")
verif(await echoue(CAND, `insert into storage.objects (bucket_id, name) values ('emploi-cv', '${CAND2}/faux.pdf')`), "impossible de déposer un CV dans le dossier d'un autre")
await comme(CAND, `select name from storage.objects`) // les autres dossiers (non uuid) ne provoquent pas d'erreur

// Gestion des tests par l'admin
const qid = (await comme(ADMIN, `select public.emploi_admin_question('${test}', 'Nouvelle ?', array['a','b','c'], 2) as id`)).rows[0].id
verif((await comme(ADMIN, `select * from public.emploi_admin_reponses('${test}')`)).rows.find((x) => x.question_id === qid).bonne === 2, "l'admin ajoute une question avec sa bonne réponse")
verif(await echoue(CAND, `select public.emploi_admin_question('${test}', 'X', array['a','b'], 0)`), 'un candidat ne peut pas ajouter de question')

// ─────────── Opérations de recrutement (005) ───────────
const etapeDe = async (uid) => (await commeAdminSql(`select etape from public.emploi_candidats where user_id = '${uid}'`)).rows[0].etape
verif(await etapeDe(CAND) === 'tests_termines', 'test terminé : le dossier passe tout seul à « Tests terminés »')
verif((await commeAdminSql(`select count(*)::int n from public.emploi_taches where cle = 'examen:${CAND}' and statut = 'a_faire'`)).rows[0].n === 1, 'test terminé : une tâche « Examiner les tests » est créée')
verif((await commeAdminSql(`select count(*)::int n from public.emploi_taches where cle = 'signal:${CAND}'`)).rows[0].n === 1, 'score au-dessus du seuil : le recruteur est prévenu')
await comme(CAND, `update public.emploi_candidats set etape = 'valide', titre = 'Comptable' where user_id = '${CAND}'`)
verif(await etapeDe(CAND) === 'tests_termines', 'un candidat ne peut pas changer lui-même son étape')
verif(await echoue(CAND, `select public.emploi_changer_etape(array['${CAND}']::uuid[], 'valide')`), "seul l'admin change les étapes")
verif(await echoue(CAND, 'select * from public.emploi_historique') || (await comme(CAND, 'select * from public.emploi_historique')).rows.length === 0, "le candidat ne lit pas l'historique interne")
await comme(ADMIN, `select public.emploi_changer_etape(array['${CAND}']::uuid[], 'preselectionne', 'Très bon profil')`)
const h = (await commeAdminSql(`select ancien, nouveau, par, commentaire from public.emploi_historique where candidat_id = '${CAND}' and type = 'etape' order by le desc limit 1`)).rows[0]
verif(h.ancien === 'tests_termines' && h.nouveau === 'preselectionne' && h.par === ADMIN && h.commentaire === 'Très bon profil', 'changement d’étape historisé (ancien, nouveau, qui, commentaire)')
verif((await commeAdminSql(`select count(*)::int n from public.emploi_taches where cle = 'entretien:${CAND}' and statut = 'a_faire'`)).rows[0].n === 1, 'présélection : tâche « Programmer l’entretien » créée')
verif((await comme(CAND, 'select * from public.emploi_mon_parcours()')).rows[0].libelle === 'Profil présélectionné', 'le candidat voit son étape en mots simples')

// Entretiens
await comme(ADMIN, `select public.emploi_programmer_entretiens(array['${CAND}']::uuid[], now() + interval '3 days', 30, 30, 'presentiel', 'Bureau Pointe-Noire')`)
verif(await etapeDe(CAND) === 'entretien_a_programmer' || await etapeDe(CAND) === 'preselectionne', 'entretien programmé : étape cohérente')
verif((await commeAdminSql(`select statut from public.emploi_taches where cle = 'entretien:${CAND}'`)).rows[0].statut === 'faite', 'entretien programmé : la tâche « Programmer » est faite')
verif((await commeAdminSql(`select count(*)::int n from public.emploi_taches where origine = 'rappel_entretien'`)).rows[0].n === 1, 'entretien programmé : rappel la veille au responsable')
verif((await comme(CAND, `select * from public.emploi_messages`)).rows.length === 1, 'le candidat reçoit le message d’entretien dans son espace')
await comme(ADMIN, `update public.emploi_entretiens set statut = 'fait', avis = 'favorable' where candidat_id = '${CAND}'`)
verif(await etapeDe(CAND) === 'entretien_effectue', 'entretien fait : étape « Entretien effectué »')
await comme(ADMIN, `select public.emploi_changer_etape(array['${CAND}']::uuid[], 'valide')`)

// Entreprise cliente créée par Agence Elite, besoin, correspondances
const cli = (await comme(ADMIN, `insert into public.emploi_entreprises (nom, secteur, statut) values ('Société ABC', 'Transport', 'validee') returning id`)).rows[0].id
await comme(ADMIN, `insert into public.emploi_clients_fiches (entreprise_id, telephone, notes) values ('${cli}', '+242 06', 'Client exigeant')`)
verif((await comme(null, `select id from public.emploi_entreprises where id = '${cli}'`)).rows.length === 0, "une entreprise cliente sans compte n'est pas visible du public")
verif((await comme(ENT, `select * from public.emploi_clients_fiches`)).rows.length === 0, 'la fiche CRM est réservée à l’admin')
verif(await echoue(ENT, `insert into public.emploi_entreprises (nom) values ('Pirate')`), "une entreprise ne peut pas créer d'autre entreprise")
const bes = (await comme(ADMIN, `insert into public.emploi_besoins (entreprise_id, poste, metier, nombre, competences, ville, pays) values ('${cli}', 'Comptable', 'Comptabilité et finance', 2, array['SYSCOHADA'], 'Pointe-Noire', 'CG') returning id`)).rows[0].id
const corr = (await comme(ADMIN, `select * from public.emploi_correspondances('${bes}')`)).rows
verif(corr.length >= 1 && corr.find((x) => x.candidat_id === CAND)?.score > 0, 'la plateforme propose les candidats qui correspondent au besoin')
verif(await echoue(CAND, `select * from public.emploi_correspondances('${bes}')`), 'la recherche de correspondances est réservée à l’admin')

// Présentation au client (Awa a donné son accord à l'inscription, « Pirate » non)
await commeAdminSql(`update public.emploi_candidats set consentement_rgpd = true where user_id = '${CAND}'`)
const p1 = (await comme(ADMIN, `select public.emploi_presenter(array['${CAND}', '${CAND2}']::uuid[], '${cli}', '${bes}', null, 'Sérieuse', true) r`)).rows[0].r
verif(p1.crees === 1 && p1.sans_accord.length === 1, 'un candidat sans accord pour être présenté est ignoré')
verif(await etapeDe(CAND) === 'presente_client', 'présentation envoyée : étape « Présenté au client »')
const p2 = (await comme(ADMIN, `select public.emploi_presenter(array['${CAND}']::uuid[], '${cli}', '${bes}') r`)).rows[0].r
verif(p2.crees === 0 && p2.deja_presentes.length === 1, 'pas de double présentation au même client pour le même besoin')
const jeton = (await commeAdminSql(`select jeton from public.emploi_presentations where entreprise_id = '${cli}'`)).rows[0].jeton
const vue = (await comme(null, `select public.emploi_presentation_publique('${jeton}') d`)).rows[0].d
verif(vue.nom === 'Awa' && vue.telephone === null && vue.email === null && !('cv_chemin' in vue), 'le lien client montre seulement les informations autorisées (pas de coordonnées)')
verif(await etapeDe(CAND) === 'attente_decision', 'lien ouvert : présentation « consultée », candidat « En attente de décision »')
verif(await echoue(null, `select public.emploi_presentation_publique(gen_random_uuid())`), 'un faux lien ne montre rien')
await comme(null, `select public.emploi_repondre_presentation('${jeton}', 'acceptee', 'On le prend')`)
verif(await etapeDe(CAND) === 'attente_documents', 'client accepte : dossier ouvert et documents demandés')
const dos = (await commeAdminSql(`select id, entreprise_id, poste from public.emploi_dossiers where candidat_id = '${CAND}'`)).rows
verif(dos.length === 1 && dos[0].poste === 'Comptable', 'client accepte : dossier administratif créé avec le poste')
verif(await echoue(null, `select public.emploi_repondre_presentation('${jeton}', 'refusee')`), 'une réponse déjà donnée ne peut pas être changée par le lien')

// Pièces
const pieces = (await comme(CAND, `select id, type_code, statut from public.emploi_pieces`)).rows
verif(pieces.length >= 5 && pieces.every((x) => x.statut === 'demandee'), 'le candidat voit les documents demandés')
verif((await comme(CAND2, `select id from public.emploi_pieces`)).rows.length === 0, "un candidat ne voit pas les documents d'un autre")
verif(await echoue(CAND2, `select public.emploi_deposer_piece('${pieces[0].id}', '${CAND2}/x.pdf', 'x.pdf')`), "impossible de déposer à la place d'un autre")
for (const pc of pieces) await comme(CAND, `select public.emploi_deposer_piece('${pc.id}', '${CAND}/${pc.type_code}.pdf', '${pc.type_code}.pdf')`)
await comme(ADMIN, `select public.emploi_verifier_piece('${pieces[0].id}', false, 'Illisible')`)
verif((await comme(CAND, `select count(*)::int n from public.emploi_messages where sujet = 'Document à renvoyer'`)).rows[0].n === 1, 'document refusé : le candidat est prévenu')
await comme(CAND, `select public.emploi_deposer_piece('${pieces[0].id}', '${CAND}/nouveau.pdf', 'nouveau.pdf')`)
for (const pc of pieces) await comme(ADMIN, `select public.emploi_verifier_piece('${pc.id}', true)`)
verif((await commeAdminSql(`select count(*)::int n from public.emploi_taches where cle = 'valider:${CAND}' and statut = 'a_faire'`)).rows[0].n === 1, 'toutes les pièces vérifiées : tâche « Valider le dossier »')
await commeAdminSql(`insert into storage.objects (bucket_id, name) values ('emploi-pieces', '${CAND}/casier.pdf')`)
verif((await comme(CAND2, `select name from storage.objects where bucket_id = 'emploi-pieces'`)).rows.length === 0, 'les pièces sont privées')

// Dossier → intégration
await comme(ADMIN, `update public.emploi_dossiers set statut = 'contrat_signe', date_prise_fonction = current_date + 7 where id = '${dos[0].id}'`)
verif(await etapeDe(CAND) === 'recrutement_confirme', 'contrat signé : « Recrutement confirmé »')
verif(await echoue(CAND, `update public.emploi_dossiers set statut = 'actif'`) || (await commeAdminSql(`select statut from public.emploi_dossiers`)).rows[0].statut === 'contrat_signe', 'le candidat ne touche pas à son dossier administratif')

// Entreprise avec compte : présentations reçues
await comme(ADMIN, `select public.emploi_presenter(array['${CAND}']::uuid[], '${ent.id}', null, null, null, true)`)
const mes = (await comme(ENT, 'select * from public.emploi_mes_presentations()')).rows
verif(mes.length === 1 && mes[0].donnees.nom === 'Awa', "l'entreprise voit les profils qu'on lui présente")
verif((await comme(AUTRE, 'select * from public.emploi_mes_presentations()')).rows.length === 0, 'une autre personne ne voit rien')

// Messages en masse, rapport
verif((await comme(ADMIN, `select public.emploi_envoyer_message(array['${CAND}', '${CAND2}']::uuid[], 'whatsapp', 'Info', 'Bonjour') n`)).rows[0].n === 2, 'message envoyé à plusieurs candidats')
const rap = (await comme(ADMIN, `select public.emploi_rapport(current_date - 30, current_date) r`)).rows[0].r
verif(rap.indicateurs.inscrits >= 2 && rap.indicateurs.acceptes === 1 && rap.indicateurs.recrutes === 1 && rap.entonnoir.length === 7, `rapport : ${rap.indicateurs.inscrits} inscrits, ${rap.indicateurs.acceptes} accepté, ${rap.indicateurs.recrutes} recruté`)
verif(await echoue(ENT, `select public.emploi_rapport(current_date - 30, current_date)`), 'le rapport est réservé à l’admin')
const lst = (await comme(ADMIN, 'select * from public.emploi_admin_candidats()')).rows
verif(lst.length >= 2 && lst.find((x) => x.id === CAND).nb_presentations === 2, 'liste recruteur complète (présentations, pièces, tests)')
verif(await echoue(CAND, 'select * from public.emploi_admin_candidats()'), 'la liste recruteur est refusée aux candidats')
// Automatisation désactivée : rien ne bouge tout seul
await commeAdminSql(`update public.emploi_automatisations set actif = false where code = 'preselection'`)
await comme(ADMIN, `select public.emploi_changer_etape(array['${CAND2}']::uuid[], 'preselectionne')`)
verif((await commeAdminSql(`select count(*)::int n from public.emploi_taches where cle = 'entretien:${CAND2}'`)).rows[0].n === 0, 'une automatisation désactivée ne fait plus rien')

console.log(`\n${ok} vérifications réussies.`)
