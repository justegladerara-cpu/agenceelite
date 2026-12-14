-- Elite Emploi : gestion complète des opérations de recrutement (2026-12-14).
-- Parcours du candidat en étapes configurables + historique, entreprises clientes (fiche CRM, contacts, échanges),
-- besoins en personnel, campagnes, présentations aux clients, entretiens, dossiers administratifs et intégration,
-- pièces justificatives, messages, tâches, automatisations réglables et rapports.
--
-- Règles de prudence :
--   * uniquement des AJOUTS : aucune table, colonne ou donnée existante n'est supprimée ;
--   * un seul changement sur une table existante : emploi_entreprises.proprietaire_id devient facultatif
--     (une entreprise cliente peut être créée par Agence Elite sans compte), et ces fiches ne sont pas lisibles par le public ;
--   * rejouable : on peut exécuter ce fichier deux fois sans erreur ni doublon ;
--   * les automatisations ne prennent jamais seules une décision définitive de recrutement
--     (elles créent des tâches, des signalements et font avancer seulement les étapes « techniques »).

create schema if not exists private;

-- ───────────────────────── Réglages ─────────────────────────

create table if not exists public.emploi_reglages (
  cle text primary key,
  valeur jsonb not null,
  maj_le timestamptz not null default now()
);
insert into public.emploi_reglages (cle, valeur) values
  ('types_recrutement', '[{"code":"placement","libelle":"Placement (CDI, CDD)"},{"code":"interim","libelle":"Intérim et mise à disposition"},{"code":"stage","libelle":"Stage"},{"code":"vivier","libelle":"Vivier (candidature spontanée)"}]'),
  ('seuil_signalement', '70'),
  ('relance_documents_jours', '3')
on conflict (cle) do nothing;

-- ───────────────────────── Étapes du parcours (configurables) ─────────────────────────

create table if not exists public.emploi_etapes (
  code text primary key,
  libelle text not null,
  libelle_candidat text not null,
  phase text not null check (phase in ('inscription', 'evaluation', 'dossier', 'client', 'recrutement', 'integration', 'clos')),
  ordre int not null default 0,
  couleur text not null default 'slate',
  -- Nombre de jours sans mouvement avant de signaler le dossier comme « en retard » (null : jamais).
  delai_alerte_jours int check (delai_alerte_jours is null or delai_alerte_jours between 1 and 365),
  -- Types de recrutement concernés (vide : tous).
  types text[] not null default '{}',
  actif boolean not null default true
);

insert into public.emploi_etapes (code, libelle, libelle_candidat, phase, ordre, couleur, delai_alerte_jours, types) values
  ('inscription_recue',      'Inscription reçue',                   'Inscription reçue',                 'inscription', 10,  'sky',     3,    '{}'),
  ('profil_a_completer',     'Profil à compléter',                  'Profil à compléter',                'inscription', 20,  'amber',   7,    '{}'),
  ('verification',           'Dossier en cours de vérification',    'Dossier en cours d’étude',          'inscription', 30,  'sky',     5,    '{}'),
  ('tests_a_faire',          'Tests à effectuer',                   'Tests à passer',                    'evaluation',  40,  'amber',   7,    '{}'),
  ('tests_termines',         'Tests terminés',                      'Tests terminés',                    'evaluation',  50,  'violet',  3,    '{}'),
  ('preselectionne',         'Présélectionné',                      'Profil présélectionné',             'evaluation',  60,  'indigo',  3,    '{}'),
  ('entretien_a_programmer', 'Entretien à programmer',              'Entretien bientôt',                 'evaluation',  70,  'violet',  3,    '{}'),
  ('entretien_effectue',     'Entretien effectué',                  'Entretien passé',                   'evaluation',  80,  'violet',  3,    '{}'),
  ('valide',                 'Candidat validé',                     'Profil validé par Agence Elite',    'evaluation',  90,  'emerald', 7,    '{}'),
  ('dossier_preparation',    'Dossier administratif en préparation','Dossier en préparation',            'dossier',     100, 'teal',    5,    '{}'),
  ('attente_documents',      'En attente de documents',             'Documents à envoyer',               'dossier',     110, 'amber',   3,    '{}'),
  ('pret_a_proposer',        'Prêt à être proposé à un client',     'Profil prêt',                       'dossier',     120, 'emerald', 10,   '{}'),
  ('presente_client',        'Présenté au client',                  'Profil présenté à une entreprise',  'client',      130, 'indigo',  5,    '{}'),
  ('attente_decision',       'En attente de décision du client',    'En attente de réponse',             'client',      140, 'amber',   7,    '{}'),
  ('accepte_client',         'Accepté par le client',               'Bonne nouvelle : profil accepté',   'client',      150, 'emerald', 3,    '{}'),
  ('refuse_client',          'Refusé par le client',                'Pas retenu cette fois',             'client',      160, 'rose',    14,   '{}'),
  ('contrat_preparation',    'Contrat en préparation',              'Contrat en préparation',            'recrutement', 170, 'teal',    5,    '{}'),
  ('recrutement_confirme',   'Recrutement confirmé',                'Recrutement confirmé',              'recrutement', 180, 'emerald', 7,    '{}'),
  ('affecte',                'Affecté',                             'Affecté à une entreprise',          'recrutement', 190, 'emerald', 7,    '{}'),
  ('integre',                'Intégré',                             'Intégré dans l’entreprise',         'integration', 200, 'emerald', 7,    '{}'),
  ('periode_essai',          'Période d’essai',                     'Période d’essai',                   'integration', 210, 'lime',    null, '{placement,interim}'),
  ('en_activite',            'En activité',                         'En poste',                          'integration', 220, 'emerald', null, '{}'),
  ('cloture',                'Candidature clôturée',                'Candidature clôturée',              'clos',        230, 'slate',   null, '{}')
on conflict (code) do nothing;

-- ───────────────────────── Candidats : parcours, responsable, consentement ─────────────────────────

alter table public.emploi_candidats add column if not exists etape text not null default 'inscription_recue';
alter table public.emploi_candidats add column if not exists etape_le timestamptz not null default now();
alter table public.emploi_candidats add column if not exists responsable_id uuid references public.emploi_profils(id) on delete set null;
alter table public.emploi_candidats add column if not exists type_recrutement text not null default 'placement';
alter table public.emploi_candidats add column if not exists source text;
alter table public.emploi_candidats add column if not exists formations text;
alter table public.emploi_candidats add column if not exists disponible_le date;
-- Le candidat accepte qu'Agence Elite présente son profil à des entreprises (modifiable dans son espace).
alter table public.emploi_candidats add column if not exists visible_recruteurs boolean not null default true;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'emploi_candidats_etape_fkey') then
    alter table public.emploi_candidats add constraint emploi_candidats_etape_fkey
      foreign key (etape) references public.emploi_etapes(code) on update cascade;
  end if;
end $$;
create index if not exists emploi_candidats_etape_idx on public.emploi_candidats (etape, etape_le);

-- ───────────────────────── Historique de tout ce qui arrive à un candidat ─────────────────────────

create table if not exists public.emploi_historique (
  id uuid primary key default gen_random_uuid(),
  candidat_id uuid not null references public.emploi_candidats(user_id) on delete cascade,
  type text not null default 'etape' check (type in ('etape', 'action', 'message', 'document', 'presentation', 'entretien', 'note', 'dossier', 'tache')),
  ancien text,
  nouveau text,
  action text not null,
  commentaire text,
  par uuid references public.emploi_profils(id) on delete set null,
  auto boolean not null default false,
  objet_id uuid,
  le timestamptz not null default now()
);
create index if not exists emploi_historique_candidat_idx on public.emploi_historique (candidat_id, le desc);
create index if not exists emploi_historique_etape_idx on public.emploi_historique (type, nouveau, le);

-- ───────────────────────── Entreprises clientes (fiche CRM) ─────────────────────────

-- Une entreprise cliente peut exister sans compte sur le site (créée par Agence Elite).
alter table public.emploi_entreprises alter column proprietaire_id drop not null;

create table if not exists public.emploi_clients_fiches (
  entreprise_id uuid primary key references public.emploi_entreprises(id) on delete cascade,
  raison_sociale text,
  telephone text,
  email text,
  adresse text,
  rccm text,
  niu text,
  relation text not null default 'client' check (relation in ('prospect', 'client', 'ancien_client')),
  responsable_id uuid references public.emploi_profils(id) on delete set null,
  notes text,
  maj_le timestamptz not null default now()
);

create table if not exists public.emploi_contacts (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.emploi_entreprises(id) on delete cascade,
  nom text not null,
  fonction text,
  telephone text,
  email text,
  principal boolean not null default false,
  cree_le timestamptz not null default now()
);
create index if not exists emploi_contacts_entreprise_idx on public.emploi_contacts (entreprise_id);

create table if not exists public.emploi_echanges (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.emploi_entreprises(id) on delete cascade,
  contact_id uuid references public.emploi_contacts(id) on delete set null,
  type text not null default 'note' check (type in ('appel', 'whatsapp', 'email', 'rendez_vous', 'note')),
  sujet text,
  resume text not null,
  le timestamptz not null default now(),
  par uuid references public.emploi_profils(id) on delete set null
);
create index if not exists emploi_echanges_entreprise_idx on public.emploi_echanges (entreprise_id, le desc);

-- ───────────────────────── Besoins en personnel et campagnes ─────────────────────────

create table if not exists public.emploi_besoins (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.emploi_entreprises(id) on delete cascade,
  poste text not null,
  metier text,
  nombre int not null default 1 check (nombre between 1 and 1000),
  competences text[] not null default '{}',
  experience_min int check (experience_min between 0 and 60),
  niveau_etudes text,
  ville text,
  pays text check (pays in ('CG', 'FR')),
  contrat text check (contrat in ('cdi', 'cdd', 'stage', 'interim', 'freelance', 'alternance')),
  type_recrutement text not null default 'placement',
  date_souhaitee date,
  salaire_min numeric check (salaire_min >= 0),
  salaire_max numeric check (salaire_max >= 0),
  devise text not null default 'XAF' check (devise in ('XAF', 'EUR')),
  description text,
  statut text not null default 'ouvert' check (statut in ('ouvert', 'en_cours', 'suspendu', 'pourvu', 'annule')),
  priorite text not null default 'normale' check (priorite in ('basse', 'normale', 'haute')),
  responsable_id uuid references public.emploi_profils(id) on delete set null,
  offre_id uuid references public.emploi_offres(id) on delete set null,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);
create index if not exists emploi_besoins_entreprise_idx on public.emploi_besoins (entreprise_id, statut);

create table if not exists public.emploi_campagnes (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  description text,
  entreprise_id uuid references public.emploi_entreprises(id) on delete set null,
  besoin_id uuid references public.emploi_besoins(id) on delete set null,
  statut text not null default 'active' check (statut in ('active', 'terminee')),
  debut date,
  fin date,
  responsable_id uuid references public.emploi_profils(id) on delete set null,
  cree_le timestamptz not null default now()
);

create table if not exists public.emploi_campagne_candidats (
  campagne_id uuid not null references public.emploi_campagnes(id) on delete cascade,
  candidat_id uuid not null references public.emploi_candidats(user_id) on delete cascade,
  ajoute_le timestamptz not null default now(),
  primary key (campagne_id, candidat_id)
);
create index if not exists emploi_campagne_candidats_candidat_idx on public.emploi_campagne_candidats (candidat_id);

-- ───────────────────────── Présentations aux clients ─────────────────────────

create table if not exists public.emploi_presentations (
  id uuid primary key default gen_random_uuid(),
  candidat_id uuid not null references public.emploi_candidats(user_id) on delete cascade,
  entreprise_id uuid not null references public.emploi_entreprises(id) on delete cascade,
  besoin_id uuid references public.emploi_besoins(id) on delete set null,
  campagne_id uuid references public.emploi_campagnes(id) on delete set null,
  statut text not null default 'preparation'
    check (statut in ('preparation', 'envoyee', 'consultee', 'attente', 'acceptee', 'refusee', 'entretien_demande')),
  -- Informations que le client peut voir (le reste est masqué).
  champs jsonb not null default '{"identite": true, "coordonnees": false, "cv": true, "tests": true, "experience": true, "formation": true}',
  avis text,
  reponse_commentaire text,
  jeton uuid not null default gen_random_uuid() unique,
  envoyee_le timestamptz,
  consultee_le timestamptz,
  reponse_le timestamptz,
  cree_par uuid references public.emploi_profils(id) on delete set null,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);
create unique index if not exists emploi_presentations_unique_idx
  on public.emploi_presentations (candidat_id, entreprise_id, coalesce(besoin_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists emploi_presentations_entreprise_idx on public.emploi_presentations (entreprise_id, statut);

-- ───────────────────────── Entretiens ─────────────────────────

create table if not exists public.emploi_entretiens (
  id uuid primary key default gen_random_uuid(),
  candidat_id uuid not null references public.emploi_candidats(user_id) on delete cascade,
  entreprise_id uuid references public.emploi_entreprises(id) on delete set null,
  besoin_id uuid references public.emploi_besoins(id) on delete set null,
  presentation_id uuid references public.emploi_presentations(id) on delete set null,
  debut timestamptz not null,
  duree_minutes int not null default 30 check (duree_minutes between 5 and 480),
  mode text not null default 'presentiel' check (mode in ('presentiel', 'telephone', 'visio')),
  lieu text,
  statut text not null default 'prevu' check (statut in ('prevu', 'fait', 'annule', 'absent')),
  avis text check (avis is null or avis in ('favorable', 'reserve', 'defavorable')),
  compte_rendu text,
  responsable_id uuid references public.emploi_profils(id) on delete set null,
  cree_le timestamptz not null default now()
);
create index if not exists emploi_entretiens_debut_idx on public.emploi_entretiens (statut, debut);
create index if not exists emploi_entretiens_candidat_idx on public.emploi_entretiens (candidat_id);

-- ───────────────────────── Dossiers administratifs, pièces, intégration ─────────────────────────

create table if not exists public.emploi_types_documents (
  code text primary key,
  libelle text not null,
  aide text,
  obligatoire boolean not null default true,
  ordre int not null default 0,
  actif boolean not null default true
);
insert into public.emploi_types_documents (code, libelle, aide, obligatoire, ordre) values
  ('piece_identite',   'Pièce d’identité (CNI ou passeport)', 'Photo lisible du recto et du verso.', true, 10),
  ('photo',            'Photo d’identité',                     'Photo récente, fond clair.',          true, 20),
  ('cv',               'CV à jour',                            null,                                  true, 30),
  ('diplomes',         'Diplômes et attestations',             'Le plus haut diplôme suffit.',        true, 40),
  ('casier',           'Casier judiciaire',                    'De moins de 3 mois.',                 true, 50),
  ('certificat_medical','Certificat médical d’aptitude',       null,                                  false, 60),
  ('acte_naissance',   'Acte de naissance',                    null,                                  false, 70),
  ('residence',        'Certificat de résidence',              null,                                  false, 80),
  ('certificats_travail','Certificats de travail',             'Des emplois précédents.',             false, 90),
  ('rib',              'Relevé d’identité bancaire (RIB)',     'Pour le paiement du salaire.',        false, 100),
  ('niu',              'NIU (numéro d’identification unique)', null,                                  false, 110)
on conflict (code) do nothing;

create table if not exists public.emploi_dossiers (
  id uuid primary key default gen_random_uuid(),
  candidat_id uuid not null references public.emploi_candidats(user_id) on delete cascade,
  entreprise_id uuid references public.emploi_entreprises(id) on delete set null,
  besoin_id uuid references public.emploi_besoins(id) on delete set null,
  presentation_id uuid references public.emploi_presentations(id) on delete set null,
  poste text,
  contrat text check (contrat is null or contrat in ('cdi', 'cdd', 'stage', 'interim', 'freelance', 'alternance')),
  salaire numeric check (salaire >= 0),
  devise text not null default 'XAF' check (devise in ('XAF', 'EUR')),
  date_prise_fonction date,
  fin_essai date,
  statut text not null default 'preparation' check (statut in (
    'preparation', 'attente_documents', 'verification', 'valide', 'contrat_preparation', 'contrat_envoye', 'contrat_signe',
    'integre', 'essai', 'actif', 'clos')),
  signature text not null default 'a_preparer' check (signature in ('a_preparer', 'envoye', 'signe', 'non_requis')),
  responsable_id uuid references public.emploi_profils(id) on delete set null,
  notes text,
  valide_le timestamptz,
  valide_par uuid references public.emploi_profils(id) on delete set null,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);
create index if not exists emploi_dossiers_candidat_idx on public.emploi_dossiers (candidat_id);
create index if not exists emploi_dossiers_statut_idx on public.emploi_dossiers (statut);

create table if not exists public.emploi_pieces (
  id uuid primary key default gen_random_uuid(),
  candidat_id uuid not null references public.emploi_candidats(user_id) on delete cascade,
  dossier_id uuid references public.emploi_dossiers(id) on delete set null,
  type_code text not null references public.emploi_types_documents(code) on update cascade,
  statut text not null default 'demandee' check (statut in ('demandee', 'deposee', 'verifiee', 'refusee')),
  chemin text,
  nom_fichier text,
  commentaire text,
  demandee_le timestamptz not null default now(),
  deposee_le timestamptz,
  verifiee_le timestamptz,
  verifiee_par uuid references public.emploi_profils(id) on delete set null
);
create unique index if not exists emploi_pieces_unique_idx on public.emploi_pieces (candidat_id, type_code);

create table if not exists public.emploi_suivis (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.emploi_dossiers(id) on delete cascade,
  type text not null default 'appel' check (type in ('appel', 'visite', 'bilan', 'note')),
  resume text not null,
  satisfaction int check (satisfaction between 1 and 5),
  le timestamptz not null default now(),
  par uuid references public.emploi_profils(id) on delete set null
);

-- ───────────────────────── Messages, tâches, automatisations ─────────────────────────

create table if not exists public.emploi_messages (
  id uuid primary key default gen_random_uuid(),
  candidat_id uuid not null references public.emploi_candidats(user_id) on delete cascade,
  canal text not null default 'espace' check (canal in ('espace', 'whatsapp', 'email', 'sms')),
  sujet text,
  texte text not null,
  par uuid references public.emploi_profils(id) on delete set null,
  le timestamptz not null default now(),
  lu_le timestamptz
);
create index if not exists emploi_messages_candidat_idx on public.emploi_messages (candidat_id, le desc);

create table if not exists public.emploi_taches (
  id uuid primary key default gen_random_uuid(),
  titre text not null,
  details text,
  type text not null default 'autre' check (type in ('appel', 'examen', 'entretien', 'documents', 'presentation', 'relance', 'dossier', 'integration', 'autre')),
  priorite text not null default 'normale' check (priorite in ('basse', 'normale', 'haute')),
  echeance timestamptz,
  statut text not null default 'a_faire' check (statut in ('a_faire', 'faite', 'annulee')),
  candidat_id uuid references public.emploi_candidats(user_id) on delete cascade,
  entreprise_id uuid references public.emploi_entreprises(id) on delete cascade,
  besoin_id uuid references public.emploi_besoins(id) on delete set null,
  dossier_id uuid references public.emploi_dossiers(id) on delete set null,
  responsable_id uuid references public.emploi_profils(id) on delete set null,
  -- 'manuel' ou le code de l'automatisation qui l'a créée.
  origine text not null default 'manuel',
  -- Clé anti-doublon pour les tâches automatiques (une seule tâche ouverte par clé).
  cle text,
  cree_par uuid references public.emploi_profils(id) on delete set null,
  cree_le timestamptz not null default now(),
  faite_le timestamptz
);
create unique index if not exists emploi_taches_cle_idx on public.emploi_taches (cle) where statut = 'a_faire';
create index if not exists emploi_taches_statut_idx on public.emploi_taches (statut, echeance);

create table if not exists public.emploi_automatisations (
  code text primary key,
  libelle text not null,
  description text not null,
  actif boolean not null default true,
  ordre int not null default 0
);
insert into public.emploi_automatisations (code, libelle, description, ordre) values
  ('profil',              'Profil rempli',                 'Quand le candidat remplit son profil : « Profil à compléter » ou « Dossier en cours de vérification ».', 10),
  ('test_termine',        'Tests terminés',                'Quand un candidat finit un test : son dossier passe à « Tests terminés » et une tâche « Examiner les résultats » est créée.', 20),
  ('criteres_atteints',   'Bon score aux tests',           'Quand la moyenne des tests atteint le seuil réglé : tâche prioritaire pour le recruteur.', 30),
  ('preselection',        'Après une présélection',        'Quand un candidat est présélectionné : tâche « Programmer l’entretien ».', 40),
  ('rappel_entretien',    'Rappel d’entretien',            'Quand un entretien est programmé : rappel au responsable la veille.', 50),
  ('entretien_fait',      'Entretien terminé',             'Quand un entretien est marqué « fait » : le dossier passe à « Entretien effectué ».', 60),
  ('documents_manquants', 'Documents manquants',           'Quand un dossier administratif est ouvert : demande des pièces obligatoires manquantes et tâche de relance.', 70),
  ('documents_complets',  'Documents complets',            'Quand toutes les pièces obligatoires sont vérifiées : tâche « Valider le dossier ».', 80),
  ('acceptation_client',  'Acceptation par le client',     'Quand un client accepte un candidat : ouverture du dossier administratif et des tâches.', 90),
  ('reponse_client',      'Réponse du client',             'Quand un client consulte, refuse ou demande un entretien : le parcours du candidat suit.', 100)
on conflict (code) do nothing;

-- ───────────────────────── Fonctions internes ─────────────────────────

create or replace function private.emploi_auto_actif(p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select a.actif from public.emploi_automatisations a where a.code = p_code), false)
$$;

create or replace function private.emploi_reglage_int(p_cle text, p_defaut int) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select (r.valeur #>> '{}')::int from public.emploi_reglages r where r.cle = p_cle), p_defaut)
$$;

-- Change l'étape d'un candidat depuis une automatisation (le garde-fou laisse passer, l'historique note « auto »).
create or replace function private.emploi_etape_auto(p_candidat uuid, p_etape text, p_commentaire text, p_depuis text[] default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_actuelle text;
begin
  select c.etape into v_actuelle from public.emploi_candidats c where c.user_id = p_candidat;
  if not found or v_actuelle = p_etape then return false; end if;
  if p_depuis is not null and not (v_actuelle = any (p_depuis)) then return false; end if;
  perform set_config('emploi.auto', 'on', true);
  perform set_config('emploi.commentaire', coalesce(p_commentaire, ''), true);
  update public.emploi_candidats set etape = p_etape where user_id = p_candidat;
  perform set_config('emploi.auto', '', true);
  perform set_config('emploi.commentaire', '', true);
  return true;
end $$;

-- Crée une tâche automatique (une seule tâche ouverte par clé).
create or replace function private.emploi_tache_auto(p_cle text, p_origine text, p_titre text, p_type text, p_candidat uuid,
  p_echeance timestamptz, p_priorite text default 'normale', p_details text default null, p_entreprise uuid default null, p_dossier uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_resp uuid;
begin
  if p_candidat is not null then
    select c.responsable_id into v_resp from public.emploi_candidats c where c.user_id = p_candidat;
  end if;
  insert into public.emploi_taches (titre, details, type, priorite, echeance, candidat_id, entreprise_id, dossier_id, responsable_id, origine, cle)
  values (p_titre, p_details, p_type, p_priorite, p_echeance, p_candidat, p_entreprise, p_dossier, v_resp, p_origine, p_cle)
  on conflict (cle) where statut = 'a_faire' do nothing;
end $$;

create or replace function private.emploi_nom(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(p.nom, ''), 'Candidat') from public.emploi_profils p where p.id = p_id
$$;

-- Pourcentage de profil rempli (inscription légère : le reste peut venir plus tard).
create or replace function private.emploi_completion(p_candidat uuid) returns int
language sql stable security definer set search_path = '' as $$
  select (case when coalesce(trim(p.telephone), '') <> '' then 20 else 0 end)
       + (case when coalesce(trim(p.ville), '') <> '' then 15 else 0 end)
       + (case when coalesce(trim(c.titre), '') <> '' or coalesce(c.metier, '') <> '' then 20 else 0 end)
       + (case when c.experience_annees is not null then 10 else 0 end)
       + (case when coalesce(c.niveau_etudes, '') <> '' then 10 else 0 end)
       + (case when c.cv_chemin is not null then 25 else 0 end)
  from public.emploi_candidats c join public.emploi_profils p on p.id = c.user_id
  where c.user_id = p_candidat
$$;

-- ───────────────────────── Garde-fou et historique sur le parcours ─────────────────────────

create or replace function private.emploi_garde_candidat() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.emploi_est_admin() and coalesce(current_setting('emploi.auto', true), '') <> 'on' then
    -- Le candidat modifie son profil : il ne peut pas changer son étape ni son suivi.
    new.etape := old.etape;
    new.etape_le := old.etape_le;
    new.responsable_id := old.responsable_id;
    new.type_recrutement := old.type_recrutement;
    new.source := old.source;
  end if;
  if new.etape is distinct from old.etape then
    new.etape_le := now();
  end if;
  return new;
end $$;
drop trigger if exists emploi_garde_candidat on public.emploi_candidats;
create trigger emploi_garde_candidat before update on public.emploi_candidats
  for each row execute function private.emploi_garde_candidat();

create or replace function private.emploi_apres_candidat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_auto boolean := coalesce(current_setting('emploi.auto', true), '') = 'on';
  v_com text := nullif(current_setting('emploi.commentaire', true), '');
  v_nom text;
  v_pct int;
begin
  if new.etape is distinct from old.etape then
    insert into public.emploi_historique (candidat_id, type, ancien, nouveau, action, commentaire, par, auto)
    values (new.user_id, 'etape', old.etape, new.etape,
            coalesce((select e.libelle from public.emploi_etapes e where e.code = new.etape), new.etape),
            v_com, auth.uid(), v_auto);
    v_nom := private.emploi_nom(new.user_id);
    if new.etape = 'preselectionne' and private.emploi_auto_actif('preselection') then
      perform private.emploi_tache_auto('entretien:' || new.user_id, 'preselection', 'Programmer l’entretien de ' || v_nom,
        'entretien', new.user_id, now() + interval '2 days', 'haute');
    end if;
    if new.etape = 'dossier_preparation' and private.emploi_auto_actif('documents_manquants') then
      perform private.emploi_demander_pieces_interne(new.user_id, null, null);
    end if;
  elsif not v_auto and auth.uid() = new.user_id and private.emploi_auto_actif('profil') then
    -- Le candidat vient de remplir son profil.
    v_pct := private.emploi_completion(new.user_id);
    if v_pct >= 80 then
      perform private.emploi_etape_auto(new.user_id, 'verification', 'Profil rempli à ' || v_pct || ' %', array['inscription_recue', 'profil_a_completer']);
    else
      perform private.emploi_etape_auto(new.user_id, 'profil_a_completer', 'Profil rempli à ' || v_pct || ' %', array['inscription_recue']);
    end if;
  end if;
  return new;
end $$;

-- Demande les pièces obligatoires qui manquent (utilisé par l'automatisation et par l'action « Demander des documents »).
create or replace function private.emploi_demander_pieces_interne(p_candidat uuid, p_types text[], p_dossier uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int; v_nom text;
begin
  with voulus as (
    select t.code from public.emploi_types_documents t
    where t.actif and (case when p_types is null then t.obligatoire else t.code = any (p_types) end)
  ), crees as (
    insert into public.emploi_pieces (candidat_id, dossier_id, type_code)
    select p_candidat, p_dossier, v.code from voulus v
    on conflict (candidat_id, type_code) do update
      set statut = 'demandee', demandee_le = now(), dossier_id = coalesce(excluded.dossier_id, public.emploi_pieces.dossier_id)
      where public.emploi_pieces.statut = 'refusee'
    returning 1
  ) select count(*) into v_n from crees;
  -- Le CV déjà déposé sur le site compte comme pièce déposée.
  update public.emploi_pieces pc set statut = 'deposee', chemin = c.cv_chemin, nom_fichier = c.cv_nom, deposee_le = now()
    from public.emploi_candidats c
   where pc.candidat_id = p_candidat and c.user_id = p_candidat and pc.type_code = 'cv' and pc.statut = 'demandee' and c.cv_chemin is not null;
  if exists (select 1 from public.emploi_pieces pc where pc.candidat_id = p_candidat and pc.statut in ('demandee', 'refusee')) then
    v_nom := private.emploi_nom(p_candidat);
    insert into public.emploi_messages (candidat_id, canal, sujet, texte, par)
    values (p_candidat, 'espace', 'Documents à envoyer',
            'Bonjour, pour avancer votre dossier, merci d’envoyer les documents demandés dans votre espace, rubrique « Mes documents ».', auth.uid());
    perform private.emploi_tache_auto('documents:' || p_candidat, 'documents_manquants', 'Relancer ' || v_nom || ' pour ses documents',
      'documents', p_candidat, now() + make_interval(days => private.emploi_reglage_int('relance_documents_jours', 3)), 'normale', null, null, p_dossier);
    perform private.emploi_etape_auto(p_candidat, 'attente_documents', 'Documents demandés', array['dossier_preparation', 'valide', 'pret_a_proposer', 'accepte_client']);
  end if;
  return v_n;
end $$;

drop trigger if exists emploi_apres_candidat on public.emploi_candidats;
create trigger emploi_apres_candidat after update on public.emploi_candidats
  for each row execute function private.emploi_apres_candidat();

-- Test terminé : mise à jour du dossier, et signalement si le score atteint le seuil.
create or replace function private.emploi_apres_resultat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_moy int; v_seuil int; v_nom text; v_titre text;
begin
  if new.termine_le is null or old.termine_le is not null then return new; end if;
  v_nom := private.emploi_nom(new.candidat_id);
  select t.titre into v_titre from public.emploi_tests t where t.id = new.test_id;
  insert into public.emploi_historique (candidat_id, type, action, commentaire, auto, objet_id)
  values (new.candidat_id, 'action', 'Test terminé : ' || coalesce(v_titre, ''), new.pourcentage || ' %' || case when new.reussi then ' (réussi)' else '' end, true, new.id);
  if private.emploi_auto_actif('test_termine') then
    perform private.emploi_etape_auto(new.candidat_id, 'tests_termines', 'Test terminé', array['inscription_recue', 'profil_a_completer', 'verification', 'tests_a_faire']);
    perform private.emploi_tache_auto('examen:' || new.candidat_id, 'test_termine', 'Examiner les tests de ' || v_nom, 'examen', new.candidat_id, now() + interval '2 days');
  end if;
  if private.emploi_auto_actif('criteres_atteints') then
    v_seuil := private.emploi_reglage_int('seuil_signalement', 70);
    select round(avg(m.meilleur)) into v_moy from (
      select max(r.pourcentage) meilleur from public.emploi_resultats r
      where r.candidat_id = new.candidat_id and r.termine_le is not null group by r.test_id) m;
    if v_moy >= v_seuil then
      perform private.emploi_tache_auto('signal:' || new.candidat_id, 'criteres_atteints',
        v_nom || ' atteint ' || v_moy || ' % de moyenne aux tests', 'examen', new.candidat_id, now() + interval '1 day', 'haute',
        'Seuil réglé à ' || v_seuil || ' %. À vous de décider de la suite.');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists emploi_apres_resultat on public.emploi_resultats;
create trigger emploi_apres_resultat after update on public.emploi_resultats
  for each row execute function private.emploi_apres_resultat();

-- Présentation : historique, réponse du client, acceptation → dossier administratif.
create or replace function private.emploi_apres_presentation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ent text; v_dossier uuid; v_poste text; v_autres int;
begin
  select e.nom into v_ent from public.emploi_entreprises e where e.id = new.entreprise_id;
  if tg_op = 'INSERT' then
    insert into public.emploi_historique (candidat_id, type, action, par, objet_id)
    values (new.candidat_id, 'presentation', 'Présentation préparée pour ' || coalesce(v_ent, 'une entreprise'), auth.uid(), new.id);
    return new;
  end if;
  if new.statut is not distinct from old.statut then return new; end if;
  insert into public.emploi_historique (candidat_id, type, ancien, nouveau, action, commentaire, par, objet_id)
  values (new.candidat_id, 'presentation', old.statut, new.statut, 'Présentation à ' || coalesce(v_ent, 'une entreprise'),
          new.reponse_commentaire, auth.uid(), new.id);

  if new.statut = 'envoyee' then
    perform private.emploi_etape_auto(new.candidat_id, 'presente_client', 'Présenté à ' || coalesce(v_ent, ''),
      array['inscription_recue', 'profil_a_completer', 'verification', 'tests_a_faire', 'tests_termines', 'preselectionne',
            'entretien_a_programmer', 'entretien_effectue', 'valide', 'dossier_preparation', 'attente_documents', 'pret_a_proposer', 'refuse_client']);
    perform private.emploi_tache_auto('reponse:' || new.id, 'reponse_client', 'Relancer ' || coalesce(v_ent, 'le client') || ' pour sa réponse',
      'relance', new.candidat_id, now() + interval '5 days', 'normale', null, new.entreprise_id);
  elsif new.statut in ('consultee', 'attente') and private.emploi_auto_actif('reponse_client') then
    perform private.emploi_etape_auto(new.candidat_id, 'attente_decision', 'Le client étudie le profil', array['presente_client']);
  elsif new.statut = 'entretien_demande' and private.emploi_auto_actif('reponse_client') then
    perform private.emploi_etape_auto(new.candidat_id, 'attente_decision', 'Le client demande un entretien', array['presente_client']);
    perform private.emploi_tache_auto('entretien_client:' || new.id, 'reponse_client', 'Organiser l’entretien avec ' || coalesce(v_ent, 'le client'),
      'entretien', new.candidat_id, now() + interval '2 days', 'haute', null, new.entreprise_id);
  elsif new.statut = 'refusee' and private.emploi_auto_actif('reponse_client') then
    select count(*) into v_autres from public.emploi_presentations p
     where p.candidat_id = new.candidat_id and p.id <> new.id and p.statut in ('envoyee', 'consultee', 'attente', 'entretien_demande', 'acceptee');
    if v_autres = 0 then
      perform private.emploi_etape_auto(new.candidat_id, 'refuse_client', 'Refusé par ' || coalesce(v_ent, 'le client'), array['presente_client', 'attente_decision']);
    end if;
  elsif new.statut = 'acceptee' and private.emploi_auto_actif('acceptation_client') then
    perform private.emploi_etape_auto(new.candidat_id, 'accepte_client', 'Accepté par ' || coalesce(v_ent, 'le client'), null);
    select b.poste into v_poste from public.emploi_besoins b where b.id = new.besoin_id;
    if not exists (select 1 from public.emploi_dossiers d where d.presentation_id = new.id) then
      insert into public.emploi_dossiers (candidat_id, entreprise_id, besoin_id, presentation_id, poste, contrat, devise, responsable_id)
      select new.candidat_id, new.entreprise_id, new.besoin_id, new.id, v_poste, b.contrat, coalesce(b.devise, 'XAF'), c.responsable_id
      from public.emploi_candidats c left join public.emploi_besoins b on b.id = new.besoin_id
      where c.user_id = new.candidat_id
      returning id into v_dossier;
      insert into public.emploi_historique (candidat_id, type, action, auto, objet_id)
      values (new.candidat_id, 'dossier', 'Dossier administratif ouvert (' || coalesce(v_ent, '') || ')', true, v_dossier);
      perform private.emploi_tache_auto('dossier:' || v_dossier, 'acceptation_client', 'Préparer le dossier et le contrat de ' || private.emploi_nom(new.candidat_id),
        'dossier', new.candidat_id, now() + interval '2 days', 'haute', null, new.entreprise_id, v_dossier);
      if private.emploi_auto_actif('documents_manquants') then
        perform private.emploi_demander_pieces_interne(new.candidat_id, null, v_dossier);
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists emploi_apres_presentation on public.emploi_presentations;
create trigger emploi_apres_presentation after insert or update on public.emploi_presentations
  for each row execute function private.emploi_apres_presentation();

create or replace function private.emploi_maj_le() returns trigger
language plpgsql set search_path = '' as $$
begin new.maj_le := now(); return new; end $$;
do $$ declare t text; begin
  foreach t in array array['emploi_presentations', 'emploi_dossiers', 'emploi_besoins', 'emploi_clients_fiches'] loop
    execute format('drop trigger if exists emploi_maj_le on public.%I', t);
    execute format('create trigger emploi_maj_le before update on public.%I for each row execute function private.emploi_maj_le()', t);
  end loop;
end $$;

-- Entretiens : rappel la veille, et « Entretien effectué » quand il est fait.
create or replace function private.emploi_apres_entretien() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_nom text := private.emploi_nom(new.candidat_id);
begin
  if tg_op = 'INSERT' then
    insert into public.emploi_historique (candidat_id, type, action, par, objet_id)
    values (new.candidat_id, 'entretien', 'Entretien programmé le ' || to_char(new.debut at time zone 'Africa/Brazzaville', 'DD/MM/YYYY à HH24:MI'), auth.uid(), new.id);
    if private.emploi_auto_actif('rappel_entretien') then
      insert into public.emploi_taches (titre, type, priorite, echeance, candidat_id, entreprise_id, responsable_id, origine, cle)
      values ('Entretien avec ' || v_nom || ' (' || to_char(new.debut at time zone 'Africa/Brazzaville', 'DD/MM à HH24:MI') || ')',
              'entretien', 'haute', greatest(now(), new.debut - interval '1 day'), new.candidat_id, new.entreprise_id,
              coalesce(new.responsable_id, (select c.responsable_id from public.emploi_candidats c where c.user_id = new.candidat_id)),
              'rappel_entretien', 'rappel:' || new.id)
      on conflict (cle) where statut = 'a_faire' do nothing;
    end if;
    -- L'entretien est programmé : la tâche « Programmer l'entretien » est faite.
    update public.emploi_taches set statut = 'faite', faite_le = now() where cle = 'entretien:' || new.candidat_id and statut = 'a_faire';
    return new;
  end if;
  if new.statut is distinct from old.statut then
    insert into public.emploi_historique (candidat_id, type, ancien, nouveau, action, commentaire, par, objet_id)
    values (new.candidat_id, 'entretien', old.statut, new.statut, 'Entretien ' || case new.statut when 'fait' then 'effectué' when 'annule' then 'annulé' when 'absent' then 'manqué (absent)' else 'reprogrammé' end,
            new.compte_rendu, auth.uid(), new.id);
    if new.statut in ('fait', 'annule', 'absent') then
      update public.emploi_taches set statut = 'faite', faite_le = now() where cle = 'rappel:' || new.id and statut = 'a_faire';
    end if;
    if new.statut = 'fait' and private.emploi_auto_actif('entretien_fait') then
      perform private.emploi_etape_auto(new.candidat_id, 'entretien_effectue', 'Entretien fait', array['preselectionne', 'entretien_a_programmer', 'tests_termines', 'verification']);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists emploi_apres_entretien on public.emploi_entretiens;
create trigger emploi_apres_entretien after insert or update on public.emploi_entretiens
  for each row execute function private.emploi_apres_entretien();

-- Pièces : historique et « Documents complets ».
create or replace function private.emploi_apres_piece() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_lib text; v_manque int;
begin
  if new.statut is not distinct from old.statut then return new; end if;
  select t.libelle into v_lib from public.emploi_types_documents t where t.code = new.type_code;
  insert into public.emploi_historique (candidat_id, type, ancien, nouveau, action, commentaire, par, objet_id)
  values (new.candidat_id, 'document', old.statut, new.statut,
          coalesce(v_lib, new.type_code) || ' : ' || case new.statut when 'deposee' then 'déposé' when 'verifiee' then 'vérifié' when 'refusee' then 'refusé' else 'demandé' end,
          new.commentaire, auth.uid(), new.id);
  if new.statut = 'refusee' then
    insert into public.emploi_messages (candidat_id, canal, sujet, texte, par)
    values (new.candidat_id, 'espace', 'Document à renvoyer', coalesce(v_lib, 'Un document') || ' n’a pas pu être accepté'
            || coalesce(' : ' || nullif(new.commentaire, ''), '') || '. Merci d’en envoyer un nouveau dans « Mes documents ».', auth.uid());
  end if;
  if new.statut = 'verifiee' and private.emploi_auto_actif('documents_complets') then
    select count(*) into v_manque from public.emploi_pieces pc join public.emploi_types_documents t on t.code = pc.type_code
     where pc.candidat_id = new.candidat_id and pc.statut <> 'verifiee' and t.obligatoire;
    if v_manque = 0 then
      update public.emploi_taches set statut = 'faite', faite_le = now() where cle = 'documents:' || new.candidat_id and statut = 'a_faire';
      perform private.emploi_tache_auto('valider:' || new.candidat_id, 'documents_complets', 'Valider le dossier de ' || private.emploi_nom(new.candidat_id),
        'dossier', new.candidat_id, now() + interval '1 day', 'haute', 'Toutes les pièces obligatoires sont vérifiées.');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists emploi_apres_piece on public.emploi_pieces;
create trigger emploi_apres_piece after update on public.emploi_pieces
  for each row execute function private.emploi_apres_piece();

-- Dossier administratif : historique des statuts, le parcours du candidat suit.
create or replace function private.emploi_apres_dossier() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_etape text;
begin
  if new.statut is not distinct from old.statut then return new; end if;
  insert into public.emploi_historique (candidat_id, type, ancien, nouveau, action, par, objet_id)
  values (new.candidat_id, 'dossier', old.statut, new.statut, 'Dossier administratif : ' || replace(new.statut, '_', ' '), auth.uid(), new.id);
  v_etape := case new.statut
    when 'preparation' then 'dossier_preparation' when 'attente_documents' then 'attente_documents'
    when 'contrat_preparation' then 'contrat_preparation' when 'contrat_envoye' then 'contrat_preparation'
    when 'contrat_signe' then 'recrutement_confirme' when 'integre' then 'integre'
    when 'essai' then 'periode_essai' when 'actif' then 'en_activite' end;
  -- Seul un administrateur fait avancer un dossier : l'étape suit sa décision.
  if v_etape is not null and private.emploi_est_admin() then
    perform private.emploi_etape_auto(new.candidat_id, v_etape, 'Suivi du dossier administratif', null);
  end if;
  return new;
end $$;
drop trigger if exists emploi_apres_dossier on public.emploi_dossiers;
create trigger emploi_apres_dossier after update on public.emploi_dossiers
  for each row execute function private.emploi_apres_dossier();

-- ───────────────────────── Sécurité (RLS) ─────────────────────────

do $$ declare t text; begin
  foreach t in array array['emploi_reglages', 'emploi_etapes', 'emploi_historique', 'emploi_clients_fiches', 'emploi_contacts', 'emploi_echanges',
    'emploi_besoins', 'emploi_campagnes', 'emploi_campagne_candidats', 'emploi_presentations', 'emploi_entretiens', 'emploi_types_documents',
    'emploi_dossiers', 'emploi_pieces', 'emploi_suivis', 'emploi_messages', 'emploi_taches', 'emploi_automatisations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "emploi admin" on public.%I', t);
    execute format('create policy "emploi admin" on public.%I for all to authenticated using ((select private.emploi_est_admin())) with check ((select private.emploi_est_admin()))', t);
  end loop;
end $$;

-- Lecture des listes utiles à tous les comptes (étapes, types de documents).
drop policy if exists "emploi etapes lecture" on public.emploi_etapes;
create policy "emploi etapes lecture" on public.emploi_etapes for select to authenticated using (true);
drop policy if exists "emploi types documents lecture" on public.emploi_types_documents;
create policy "emploi types documents lecture" on public.emploi_types_documents for select to authenticated using (true);
-- Le candidat lit ses messages et ses pièces (dépôt par la fonction emploi_deposer_piece).
drop policy if exists "emploi messages candidat" on public.emploi_messages;
create policy "emploi messages candidat" on public.emploi_messages for select to authenticated using (candidat_id = (select auth.uid()));
drop policy if exists "emploi pieces candidat" on public.emploi_pieces;
create policy "emploi pieces candidat" on public.emploi_pieces for select to authenticated using (candidat_id = (select auth.uid()));

-- Les entreprises clientes créées par Agence Elite (sans compte) ne sont pas visibles du public.
drop policy if exists "emploi entreprises lecture" on public.emploi_entreprises;
create policy "emploi entreprises lecture" on public.emploi_entreprises for select to anon, authenticated
  using ((statut = 'validee' and proprietaire_id is not null) or proprietaire_id = (select auth.uid()) or (select private.emploi_est_admin()));
drop policy if exists "emploi entreprises ajout admin" on public.emploi_entreprises;
create policy "emploi entreprises ajout admin" on public.emploi_entreprises for insert to authenticated
  with check ((select private.emploi_est_admin()));

-- Le CV d'un candidat présenté (avec le CV autorisé) est lisible par l'entreprise qui a un compte.
create or replace function private.emploi_cv_transmis(p_dossier text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.emploi_envois v
    join public.emploi_candidatures c on c.id = v.candidature_id
    join public.emploi_entreprises e on e.id = v.entreprise_id
    where c.candidat_id::text = p_dossier and e.proprietaire_id = auth.uid()
  ) or exists (
    select 1 from public.emploi_presentations pr
    join public.emploi_entreprises e on e.id = pr.entreprise_id
    where pr.candidat_id::text = p_dossier and e.proprietaire_id = auth.uid()
      and pr.statut <> 'preparation' and coalesce((pr.champs ->> 'cv')::boolean, false)
  )
$$;

-- ───────────────────────── Stockage des pièces justificatives ─────────────────────────
-- Dossier privé : emploi-pieces/<id du candidat>/<fichier>. PDF ou photo, 10 Mo au plus.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('emploi-pieces', 'emploi-pieces', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/msword',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;

drop policy if exists "emploi pieces lecture" on storage.objects;
create policy "emploi pieces lecture" on storage.objects for select to authenticated
  using (bucket_id = 'emploi-pieces' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.emploi_est_admin())));
drop policy if exists "emploi pieces ajout" on storage.objects;
create policy "emploi pieces ajout" on storage.objects for insert to authenticated
  with check (bucket_id = 'emploi-pieces' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.emploi_est_admin())));
-- L'admin peut aussi lire les CV pour les joindre aux pièces (déjà permis par « emploi cv lecture »).

-- ───────────────────────── Fonctions appelées par le site ─────────────────────────

create or replace function private.emploi_exiger_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.emploi_est_admin() then raise exception 'Réservé à l''administrateur.'; end if;
end $$;

-- Liste complète des candidats pour le recruteur (une ligne par candidat).
create or replace function public.emploi_admin_candidats()
returns table (
  id uuid, nom text, email text, telephone text, ville text, pays text, inscrit_le timestamptz,
  titre text, metier text, competences text[], langues text[], experience_annees int, niveau_etudes text, formations text,
  disponible boolean, disponible_le date, cv_chemin text, cv_nom text, consentement boolean, visible_recruteurs boolean,
  etape text, etape_le timestamptz, responsable_id uuid, type_recrutement text, source text,
  completion int, tests jsonb, moyenne_tests int, nb_candidatures int, nb_presentations int, presentations_actives int,
  pieces_manquantes int, pieces_a_verifier int, campagnes uuid[], taches_ouvertes int, prochain_entretien timestamptz, doublon boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.emploi_exiger_admin();
  return query
  with tel as (
    select regexp_replace(coalesce(p.telephone, ''), '\D', '', 'g') t from public.emploi_profils p
    where length(regexp_replace(coalesce(p.telephone, ''), '\D', '', 'g')) >= 8 and p.role = 'candidat'
    group by 1 having count(*) > 1
  )
  select c.user_id, p.nom, u.email::text, p.telephone, p.ville, p.pays, p.cree_le,
    c.titre, c.metier, c.competences, c.langues, c.experience_annees, c.niveau_etudes, c.formations,
    c.disponible, c.disponible_le, c.cv_chemin, c.cv_nom, c.consentement_rgpd, c.visible_recruteurs,
    c.etape, c.etape_le, c.responsable_id, c.type_recrutement, c.source,
    private.emploi_completion(c.user_id),
    coalesce((select jsonb_agg(jsonb_build_object('test_id', m.test_id, 'titre', m.titre, 'pourcentage', m.meilleur, 'reussi', m.reussi) order by m.titre)
              from (select r.test_id, t.titre, max(r.pourcentage) meilleur, bool_or(r.reussi) reussi
                    from public.emploi_resultats r join public.emploi_tests t on t.id = r.test_id
                    where r.candidat_id = c.user_id and r.termine_le is not null group by r.test_id, t.titre) m), '[]'::jsonb),
    (select round(avg(m.meilleur))::int from (select max(r.pourcentage) meilleur from public.emploi_resultats r
       where r.candidat_id = c.user_id and r.termine_le is not null group by r.test_id) m),
    (select count(*)::int from public.emploi_candidatures ca where ca.candidat_id = c.user_id),
    (select count(*)::int from public.emploi_presentations pr where pr.candidat_id = c.user_id and pr.statut <> 'preparation'),
    (select count(*)::int from public.emploi_presentations pr where pr.candidat_id = c.user_id and pr.statut in ('envoyee', 'consultee', 'attente', 'entretien_demande')),
    (select count(*)::int from public.emploi_pieces pc where pc.candidat_id = c.user_id and pc.statut in ('demandee', 'refusee')),
    (select count(*)::int from public.emploi_pieces pc where pc.candidat_id = c.user_id and pc.statut = 'deposee'),
    coalesce((select array_agg(cc.campagne_id) from public.emploi_campagne_candidats cc where cc.candidat_id = c.user_id), '{}'),
    (select count(*)::int from public.emploi_taches ta where ta.candidat_id = c.user_id and ta.statut = 'a_faire'),
    (select min(en.debut) from public.emploi_entretiens en where en.candidat_id = c.user_id and en.statut = 'prevu' and en.debut > now() - interval '2 hours'),
    exists (select 1 from tel where tel.t = regexp_replace(coalesce(p.telephone, ''), '\D', '', 'g'))
  from public.emploi_candidats c
  join public.emploi_profils p on p.id = c.user_id
  join auth.users u on u.id = c.user_id
  order by c.etape_le desc;
end $$;

-- Change l'étape d'un ou plusieurs candidats (historisé, avec commentaire).
create or replace function public.emploi_changer_etape(p_candidats uuid[], p_etape text, p_commentaire text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  perform private.emploi_exiger_admin();
  if not exists (select 1 from public.emploi_etapes e where e.code = p_etape) then raise exception 'Étape inconnue.'; end if;
  perform set_config('emploi.commentaire', coalesce(p_commentaire, ''), true);
  update public.emploi_candidats c set etape = p_etape where c.user_id = any (p_candidats) and c.etape <> p_etape;
  get diagnostics v_n = row_count;
  perform set_config('emploi.commentaire', '', true);
  return v_n;
end $$;

-- Attribue un responsable, un type de recrutement ou une campagne à plusieurs candidats.
create or replace function public.emploi_attribuer(p_candidats uuid[], p_responsable uuid default null, p_type text default null, p_campagne uuid default null)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int := 0;
begin
  perform private.emploi_exiger_admin();
  if p_responsable is not null then
    if not exists (select 1 from public.emploi_profils p where p.id = p_responsable and p.role = 'admin') then raise exception 'Responsable inconnu.'; end if;
    update public.emploi_candidats c set responsable_id = p_responsable where c.user_id = any (p_candidats);
    get diagnostics v_n = row_count;
    insert into public.emploi_historique (candidat_id, type, action, par)
    select x, 'action', 'Suivi confié à ' || private.emploi_nom(p_responsable), auth.uid() from unnest(p_candidats) x;
  end if;
  if p_type is not null then
    update public.emploi_candidats c set type_recrutement = p_type where c.user_id = any (p_candidats);
    get diagnostics v_n = row_count;
  end if;
  if p_campagne is not null then
    insert into public.emploi_campagne_candidats (campagne_id, candidat_id)
    select p_campagne, x from unnest(p_candidats) x on conflict do nothing;
    get diagnostics v_n = row_count;
    insert into public.emploi_historique (candidat_id, type, action, par)
    select x, 'action', 'Ajouté à la campagne « ' || (select ca.nom from public.emploi_campagnes ca where ca.id = p_campagne) || ' »', auth.uid() from unnest(p_candidats) x;
  end if;
  return v_n;
end $$;

-- Enregistre un message (visible dans l'espace du candidat). Le site ouvre WhatsApp ou l'e-mail si le canal le demande.
create or replace function public.emploi_envoyer_message(p_candidats uuid[], p_canal text, p_sujet text, p_texte text)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  perform private.emploi_exiger_admin();
  if coalesce(trim(p_texte), '') = '' then raise exception 'Le message est vide.'; end if;
  insert into public.emploi_messages (candidat_id, canal, sujet, texte, par)
  select x, p_canal, nullif(trim(p_sujet), ''), p_texte, auth.uid() from unnest(p_candidats) x;
  get diagnostics v_n = row_count;
  insert into public.emploi_historique (candidat_id, type, action, commentaire, par)
  select x, 'message', 'Message envoyé (' || p_canal || ')', left(p_texte, 300), auth.uid() from unnest(p_candidats) x;
  return v_n;
end $$;

-- Demande des documents à plusieurs candidats (types choisis, ou pièces obligatoires si null).
create or replace function public.emploi_demander_documents(p_candidats uuid[], p_types text[] default null)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int := 0; x uuid;
begin
  perform private.emploi_exiger_admin();
  foreach x in array p_candidats loop
    v_n := v_n + private.emploi_demander_pieces_interne(x, p_types,
      (select d.id from public.emploi_dossiers d where d.candidat_id = x and d.statut <> 'clos' order by d.cree_le desc limit 1));
  end loop;
  return v_n;
end $$;

-- Programme des entretiens à la suite (un créneau par candidat).
create or replace function public.emploi_programmer_entretiens(p_candidats uuid[], p_debut timestamptz, p_ecart_minutes int default 30,
  p_duree int default 30, p_mode text default 'presentiel', p_lieu text default null, p_entreprise uuid default null, p_besoin uuid default null)
returns int language plpgsql security definer set search_path = '' as $$
declare i int := 0; x uuid;
begin
  perform private.emploi_exiger_admin();
  foreach x in array p_candidats loop
    insert into public.emploi_entretiens (candidat_id, entreprise_id, besoin_id, debut, duree_minutes, mode, lieu, responsable_id)
    values (x, p_entreprise, p_besoin, p_debut + make_interval(mins => i * greatest(p_ecart_minutes, 0)), p_duree, p_mode, p_lieu, auth.uid());
    perform private.emploi_etape_auto(x, 'entretien_a_programmer', 'Entretien programmé', array['tests_termines', 'preselectionne', 'verification', 'inscription_recue', 'profil_a_completer', 'tests_a_faire']);
    insert into public.emploi_messages (candidat_id, canal, sujet, texte, par)
    values (x, 'espace', 'Entretien', 'Vous avez un entretien le ' || to_char((p_debut + make_interval(mins => i * greatest(p_ecart_minutes, 0))) at time zone 'Africa/Brazzaville', 'DD/MM/YYYY à HH24:MI')
            || coalesce(' (' || nullif(p_lieu, '') || ')', '') || '. Merci d’être à l’heure.', auth.uid());
    i := i + 1;
  end loop;
  return i;
end $$;

-- Présente des candidats à une entreprise. Les candidats sans accord pour être présentés sont ignorés.
create or replace function public.emploi_presenter(p_candidats uuid[], p_entreprise uuid, p_besoin uuid default null,
  p_champs jsonb default null, p_avis text default null, p_envoyer boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare x uuid; v_ok int := 0; v_refus text[] := '{}'; v_deja text[] := '{}'; v_id uuid;
begin
  perform private.emploi_exiger_admin();
  if not exists (select 1 from public.emploi_entreprises e where e.id = p_entreprise) then raise exception 'Entreprise inconnue.'; end if;
  foreach x in array p_candidats loop
    if not exists (select 1 from public.emploi_candidats c where c.user_id = x and c.consentement_rgpd and c.visible_recruteurs) then
      v_refus := v_refus || private.emploi_nom(x);
      continue;
    end if;
    insert into public.emploi_presentations (candidat_id, entreprise_id, besoin_id, campagne_id, champs, avis, cree_par)
    values (x, p_entreprise, p_besoin, (select ca.id from public.emploi_campagnes ca where ca.besoin_id = p_besoin limit 1),
            coalesce(p_champs, '{"identite": true, "coordonnees": false, "cv": true, "tests": true, "experience": true, "formation": true}'),
            p_avis, auth.uid())
    on conflict do nothing
    returning id into v_id;
    if v_id is null then v_deja := v_deja || private.emploi_nom(x); continue; end if;
    if p_envoyer then
      update public.emploi_presentations set statut = 'envoyee', envoyee_le = now() where id = v_id;
    end if;
    v_ok := v_ok + 1;
    v_id := null;
  end loop;
  return jsonb_build_object('crees', v_ok, 'sans_accord', to_jsonb(v_refus), 'deja_presentes', to_jsonb(v_deja));
end $$;

-- Change le statut d'une présentation (admin).
create or replace function public.emploi_presentation_statut(p_presentation uuid, p_statut text, p_commentaire text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.emploi_exiger_admin();
  update public.emploi_presentations p set statut = p_statut,
    envoyee_le = case when p_statut = 'envoyee' then coalesce(p.envoyee_le, now()) else p.envoyee_le end,
    reponse_le = case when p_statut in ('acceptee', 'refusee', 'entretien_demande') then now() else p.reponse_le end,
    reponse_commentaire = coalesce(p_commentaire, p.reponse_commentaire)
  where p.id = p_presentation;
  if not found then raise exception 'Présentation introuvable.'; end if;
end $$;

-- Dossier de présentation lu par le client (lien privé) : seulement les informations autorisées.
create or replace function private.emploi_presentation_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', pr.id, 'statut', pr.statut, 'envoyee_le', pr.envoyee_le, 'avis', pr.avis, 'reponse_commentaire', pr.reponse_commentaire,
    'entreprise', e.nom, 'poste', coalesce(b.poste, c.titre),
    'nom', case when (pr.champs ->> 'identite')::boolean then p.nom else 'Candidat ' || upper(left(p.nom, 1)) || '.' end,
    'telephone', case when (pr.champs ->> 'coordonnees')::boolean then p.telephone end,
    'email', case when (pr.champs ->> 'coordonnees')::boolean then (select u.email::text from auth.users u where u.id = c.user_id) end,
    'ville', p.ville, 'pays', p.pays, 'titre', c.titre, 'metier', c.metier,
    'resume', case when (pr.champs ->> 'experience')::boolean then c.resume end,
    'experience_annees', case when (pr.champs ->> 'experience')::boolean then c.experience_annees end,
    'competences', c.competences, 'langues', c.langues,
    'niveau_etudes', case when (pr.champs ->> 'formation')::boolean then c.niveau_etudes end,
    'formations', case when (pr.champs ->> 'formation')::boolean then c.formations end,
    'disponible', c.disponible, 'disponible_le', c.disponible_le,
    'cv', (pr.champs ->> 'cv')::boolean and c.cv_chemin is not null,
    'cv_chemin', case when (pr.champs ->> 'cv')::boolean then c.cv_chemin end,
    'tests', case when (pr.champs ->> 'tests')::boolean then coalesce((
      select jsonb_agg(jsonb_build_object('titre', m.titre, 'pourcentage', m.meilleur, 'reussi', m.reussi) order by m.titre)
      from (select t.titre, max(r.pourcentage) meilleur, bool_or(r.reussi) reussi from public.emploi_resultats r
            join public.emploi_tests t on t.id = r.test_id where r.candidat_id = c.user_id and r.termine_le is not null group by t.titre) m), '[]'::jsonb)
      else '[]'::jsonb end)
  from public.emploi_presentations pr
  join public.emploi_candidats c on c.user_id = pr.candidat_id
  join public.emploi_profils p on p.id = c.user_id
  join public.emploi_entreprises e on e.id = pr.entreprise_id
  left join public.emploi_besoins b on b.id = pr.besoin_id
  where pr.id = p_id
$$;

create or replace function public.emploi_presentation_publique(p_jeton uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.emploi_presentations%rowtype;
begin
  select * into v from public.emploi_presentations p where p.jeton = p_jeton and p.statut <> 'preparation';
  if not found then raise exception 'Ce lien n’est plus valable.'; end if;
  if v.consultee_le is null then
    update public.emploi_presentations p set consultee_le = now(),
      statut = case when p.statut = 'envoyee' then 'consultee' else p.statut end
    where p.id = v.id;
  end if;
  return private.emploi_presentation_json(v.id) - 'cv_chemin';
end $$;

-- Réponse du client depuis le lien privé ou son espace entreprise.
create or replace function public.emploi_repondre_presentation(p_jeton uuid, p_reponse text, p_commentaire text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_reponse not in ('acceptee', 'refusee', 'entretien_demande', 'attente') then raise exception 'Réponse inconnue.'; end if;
  update public.emploi_presentations p set statut = p_reponse, reponse_le = now(), reponse_commentaire = left(p_commentaire, 2000)
   where p.jeton = p_jeton and p.statut in ('envoyee', 'consultee', 'attente', 'entretien_demande');
  if not found then raise exception 'Ce lien n’est plus valable ou la réponse est déjà donnée.'; end if;
end $$;

-- Présentations reçues par l'entreprise connectée.
create or replace function public.emploi_mes_presentations()
returns table (jeton uuid, donnees jsonb)
language sql stable security definer set search_path = '' as $$
  select pr.jeton, private.emploi_presentation_json(pr.id)
  from public.emploi_presentations pr
  where pr.entreprise_id = private.emploi_mon_entreprise() and pr.statut <> 'preparation'
  order by pr.envoyee_le desc nulls last
$$;

-- Candidats qui correspondent à un besoin, avec un score sur 100 et les raisons.
create or replace function public.emploi_correspondances(p_besoin uuid)
returns table (candidat_id uuid, nom text, titre text, metier text, ville text, experience_annees int, niveau_etudes text,
  etape text, moyenne_tests int, score int, raisons text[], deja_presente boolean, cv boolean)
language plpgsql stable security definer set search_path = '' as $$
declare b public.emploi_besoins%rowtype;
  niveaux constant text[] := array['Sans diplôme', 'BEPC / Brevet', 'CAP / BEP', 'Bac', 'Bac +2 (BTS, DUT)', 'Licence (Bac +3)', 'Master (Bac +5)', 'Doctorat'];
begin
  perform private.emploi_exiger_admin();
  select * into b from public.emploi_besoins x where x.id = p_besoin;
  if not found then raise exception 'Besoin introuvable.'; end if;
  return query
  with base as (
    select c.user_id, p.nom, c.titre, c.metier, p.ville, p.pays, c.experience_annees, c.niveau_etudes, c.etape, c.disponible, c.cv_chemin,
      lower(coalesce(c.titre, '') || ' ' || coalesce(c.resume, '') || ' ' || array_to_string(c.competences, ' ')) texte,
      (select round(avg(m.meilleur))::int from (select max(r.pourcentage) meilleur from public.emploi_resultats r
        where r.candidat_id = c.user_id and r.termine_le is not null group by r.test_id) m) moy
    from public.emploi_candidats c join public.emploi_profils p on p.id = c.user_id
    where c.etape not in ('cloture', 'en_activite', 'integre', 'periode_essai', 'affecte', 'recrutement_confirme') and c.visible_recruteurs
  ), notes as (
    select base.*,
      case when b.metier is not null and base.metier = b.metier then 25
           when base.texte like '%' || lower(b.poste) || '%' then 20 else 0 end n_metier,
      case when cardinality(b.competences) = 0 then 15
           else round(30.0 * (select count(*) from unnest(b.competences) k where base.texte like '%' || lower(trim(k)) || '%') / cardinality(b.competences)) end n_comp,
      case when b.experience_min is null then 10 when coalesce(base.experience_annees, 0) >= b.experience_min then 15
           when base.experience_annees is not null then round(15.0 * base.experience_annees / greatest(b.experience_min, 1)) else 0 end n_exp,
      case when b.niveau_etudes is null then 5 when array_position(niveaux, base.niveau_etudes) >= array_position(niveaux, b.niveau_etudes) then 10 else 0 end n_niv,
      case when b.ville is not null and lower(base.ville) = lower(b.ville) then 10 when b.pays is not null and base.pays = b.pays then 5
           when b.ville is null and b.pays is null then 5 else 0 end n_lieu,
      case when base.disponible then 5 else 0 end n_dispo,
      round(coalesce(base.moy, 0) * 0.05) n_tests
    from base
  )
  select n.user_id, n.nom, n.titre, n.metier, n.ville, n.experience_annees, n.niveau_etudes, n.etape, n.moy,
    least(100, (n.n_metier + n.n_comp + n.n_exp + n.n_niv + n.n_lieu + n.n_dispo + n.n_tests)::int),
    array_remove(array[
      case when n.n_metier >= 20 then 'Métier correspondant' end,
      case when n.n_comp >= 20 then 'Compétences trouvées' when n.n_comp > 0 then 'Une partie des compétences' end,
      case when n.n_exp >= 15 then 'Expérience suffisante' end,
      case when n.n_niv = 10 then 'Niveau d’études suffisant' end,
      case when n.n_lieu = 10 then 'Même ville' end,
      case when coalesce(n.moy, 0) >= 70 then 'Bons résultats aux tests' end,
      case when n.cv_chemin is null then 'Pas de CV' end], null),
    exists (select 1 from public.emploi_presentations pr where pr.candidat_id = n.user_id and pr.entreprise_id = b.entreprise_id),
    n.cv_chemin is not null
  from notes n
  order by 10 desc, n.nom
  limit 200;
end $$;

-- Le candidat dépose une pièce demandée (le fichier est déjà envoyé dans son dossier privé).
create or replace function public.emploi_deposer_piece(p_piece uuid, p_chemin text, p_nom text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if split_part(p_chemin, '/', 1) <> auth.uid()::text and not private.emploi_est_admin() then raise exception 'Fichier refusé.'; end if;
  update public.emploi_pieces pc set statut = 'deposee', chemin = p_chemin, nom_fichier = left(p_nom, 200), deposee_le = now(), commentaire = null
   where pc.id = p_piece and (pc.candidat_id = auth.uid() or private.emploi_est_admin()) and pc.statut in ('demandee', 'refusee', 'deposee');
  if not found then raise exception 'Document introuvable.'; end if;
end $$;

-- Le recruteur vérifie une pièce.
create or replace function public.emploi_verifier_piece(p_piece uuid, p_ok boolean, p_commentaire text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.emploi_exiger_admin();
  update public.emploi_pieces pc set statut = case when p_ok then 'verifiee' else 'refusee' end, commentaire = p_commentaire,
    verifiee_le = now(), verifiee_par = auth.uid()
   where pc.id = p_piece;
  if not found then raise exception 'Document introuvable.'; end if;
end $$;

-- Espace candidat : mon parcours (étapes en mots simples, sans commentaires internes).
create or replace function public.emploi_mon_parcours()
returns table (etape text, libelle text, phase text, depuis timestamptz, completion int, historique jsonb)
language sql stable security definer set search_path = '' as $$
  select c.etape, e.libelle_candidat, e.phase, c.etape_le, private.emploi_completion(c.user_id),
    coalesce((select jsonb_agg(jsonb_build_object('libelle', coalesce(e2.libelle_candidat, h.nouveau), 'le', h.le) order by h.le desc)
              from public.emploi_historique h left join public.emploi_etapes e2 on e2.code = h.nouveau
              where h.candidat_id = c.user_id and h.type = 'etape'), '[]'::jsonb)
  from public.emploi_candidats c join public.emploi_etapes e on e.code = c.etape
  where c.user_id = auth.uid()
$$;

create or replace function public.emploi_message_lu(p_message uuid)
returns void language sql security definer set search_path = '' as $$
  update public.emploi_messages m set lu_le = coalesce(m.lu_le, now()) where m.id = p_message and m.candidat_id = auth.uid()
$$;

-- Administrateurs (responsables possibles).
create or replace function public.emploi_admin_responsables()
returns table (id uuid, nom text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.emploi_exiger_admin();
  return query select p.id, coalesce(nullif(p.nom, ''), 'Administrateur') from public.emploi_profils p where p.role = 'admin' order by 2;
end $$;

-- Rapport de pilotage : indicateurs, taux de passage, délais, performances (filtres facultatifs).
create or replace function public.emploi_rapport(p_debut date, p_fin date, p_entreprise uuid default null, p_campagne uuid default null,
  p_responsable uuid default null, p_poste text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d timestamptz := p_debut::timestamptz;
  f timestamptz := (p_fin + 1)::timestamptz;
  r jsonb;
begin
  perform private.emploi_exiger_admin();
  with cands as (
    select c.user_id, c.responsable_id, c.etape, c.etape_le, p.cree_le from public.emploi_candidats c join public.emploi_profils p on p.id = c.user_id
    where (p_responsable is null or c.responsable_id = p_responsable)
      and (p_campagne is null or exists (select 1 from public.emploi_campagne_candidats cc where cc.candidat_id = c.user_id and cc.campagne_id = p_campagne))
      and (p_entreprise is null or exists (select 1 from public.emploi_presentations pr where pr.candidat_id = c.user_id and pr.entreprise_id = p_entreprise)
           or exists (select 1 from public.emploi_dossiers dd where dd.candidat_id = c.user_id and dd.entreprise_id = p_entreprise))
      and (p_poste is null or exists (select 1 from public.emploi_presentations pr join public.emploi_besoins b on b.id = pr.besoin_id
           where pr.candidat_id = c.user_id and b.poste ilike '%' || p_poste || '%'))
  ), atteint as (  -- première date à laquelle chaque candidat a atteint chaque étape
    select h.candidat_id, h.nouveau etape, min(h.le) le from public.emploi_historique h
    where h.type = 'etape' and h.candidat_id in (select user_id from cands) group by 1, 2
  ), pres as (
    select pr.* from public.emploi_presentations pr
    where pr.candidat_id in (select user_id from cands) and (p_entreprise is null or pr.entreprise_id = p_entreprise)
  ), etape_jalons as (  -- jalon atteint = l’étape elle-même OU une étape plus loin (un candidat présenté a forcément été validé)
    select a.candidat_id,
      min(a.le) filter (where e.ordre >= (select ordre from public.emploi_etapes where code = 'tests_termines') and a.etape <> 'cloture') evalue,
      min(a.le) filter (where e.ordre >= (select ordre from public.emploi_etapes where code = 'preselectionne') and a.etape <> 'cloture') preselectionne,
      min(a.le) filter (where e.ordre >= (select ordre from public.emploi_etapes where code = 'valide') and a.etape <> 'cloture') valide,
      min(a.le) filter (where e.ordre >= (select ordre from public.emploi_etapes where code = 'presente_client') and a.etape <> 'cloture') presente,
      min(a.le) filter (where e.ordre >= (select ordre from public.emploi_etapes where code = 'accepte_client') and a.etape not in ('refuse_client', 'cloture')) accepte,
      min(a.le) filter (where e.ordre >= (select ordre from public.emploi_etapes where code = 'recrutement_confirme') and a.etape <> 'cloture') recrute,
      min(a.le) filter (where e.ordre >= (select ordre from public.emploi_etapes where code = 'integre') and a.etape <> 'cloture') integre
    from atteint a join public.emploi_etapes e on e.code = a.etape group by 1
  )
  select jsonb_build_object(
    'indicateurs', jsonb_build_object(
      'inscrits', (select count(*) from cands where cree_le >= d and cree_le < f),
      'candidatures_traitees', (select count(*) from public.emploi_candidatures ca where ca.candidat_id in (select user_id from cands) and ca.statut <> 'nouvelle' and ca.maj_le >= d and ca.maj_le < f),
      'tests', (select count(*) from public.emploi_resultats r where r.candidat_id in (select user_id from cands) and r.termine_le >= d and r.termine_le < f),
      'preselectionnes', (select count(*) from etape_jalons j where j.preselectionne >= d and j.preselectionne < f),
      'valides', (select count(*) from etape_jalons j where j.valide >= d and j.valide < f),
      'proposes', (select count(distinct candidat_id) from pres where envoyee_le >= d and envoyee_le < f),
      'presentations', (select count(*) from pres where envoyee_le >= d and envoyee_le < f),
      'acceptes', (select count(*) from pres where statut = 'acceptee' and reponse_le >= d and reponse_le < f),
      'refuses', (select count(*) from pres where statut = 'refusee' and reponse_le >= d and reponse_le < f),
      'recrutes', (select count(*) from etape_jalons j where j.recrute >= d and j.recrute < f),
      'integres', (select count(*) from etape_jalons j where j.integre >= d and j.integre < f),
      'bloques', (select count(*) from cands c join public.emploi_etapes e on e.code = c.etape
                   where e.delai_alerte_jours is not null and c.etape_le < now() - make_interval(days => e.delai_alerte_jours)),
      'demandes_ouvertes', (select count(*) from public.emploi_besoins b where b.statut in ('ouvert', 'en_cours') and (p_entreprise is null or b.entreprise_id = p_entreprise)),
      'postes_a_pourvoir', (select coalesce(sum(greatest(b.nombre - (select count(*) from public.emploi_dossiers dd where dd.besoin_id = b.id and dd.statut in ('contrat_signe', 'integre', 'essai', 'actif')), 0)), 0)
                             from public.emploi_besoins b where b.statut in ('ouvert', 'en_cours') and (p_entreprise is null or b.entreprise_id = p_entreprise))
    ),
    'entonnoir', (select jsonb_agg(x order by x.ordre) from (
      select 1 ordre, 'Inscrits' etape, count(*) n from cands where cree_le >= d and cree_le < f
      union all select 2, 'Évalués (tests, entretien)', count(*) from etape_jalons j join cands c on c.user_id = j.candidat_id where c.cree_le >= d and c.cree_le < f and j.evalue is not null
      union all select 3, 'Validés', count(*) from etape_jalons j join cands c on c.user_id = j.candidat_id where c.cree_le >= d and c.cree_le < f and j.valide is not null
      union all select 4, 'Présentés aux clients', count(*) from etape_jalons j join cands c on c.user_id = j.candidat_id where c.cree_le >= d and c.cree_le < f and j.presente is not null
      union all select 5, 'Acceptés', count(*) from etape_jalons j join cands c on c.user_id = j.candidat_id where c.cree_le >= d and c.cree_le < f and j.accepte is not null
      union all select 6, 'Recrutés', count(*) from etape_jalons j join cands c on c.user_id = j.candidat_id where c.cree_le >= d and c.cree_le < f and j.recrute is not null
      union all select 7, 'Intégrés', count(*) from etape_jalons j join cands c on c.user_id = j.candidat_id where c.cree_le >= d and c.cree_le < f and j.integre is not null
    ) x),
    'delais', jsonb_build_object(
      'inscription_validation', (select round(avg(extract(epoch from j.valide - c.cree_le) / 86400)::numeric, 1) from etape_jalons j join cands c on c.user_id = j.candidat_id where j.valide >= d and j.valide < f),
      'validation_presentation', (select round(avg(extract(epoch from j.presente - j.valide) / 86400)::numeric, 1) from etape_jalons j where j.presente >= d and j.presente < f and j.valide is not null and j.presente > j.valide),
      'presentation_reponse', (select round(avg(extract(epoch from pr.reponse_le - pr.envoyee_le) / 86400)::numeric, 1) from pres pr where pr.reponse_le >= d and pr.reponse_le < f and pr.envoyee_le is not null),
      'acceptation_prise_poste', (select round(avg(dd.date_prise_fonction - pr.reponse_le::date)::numeric, 1) from public.emploi_dossiers dd join pres pr on pr.id = dd.presentation_id
                                  where dd.date_prise_fonction is not null and pr.reponse_le >= d and pr.reponse_le < f)
    ),
    'recruteurs', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
      select p.nom,
        (select count(*) from cands c where c.responsable_id = p.id) suivis,
        (select count(*) from public.emploi_historique h where h.par = p.id and h.le >= d and h.le < f) actions,
        (select count(*) from etape_jalons j join cands c on c.user_id = j.candidat_id where c.responsable_id = p.id and j.valide >= d and j.valide < f) valides,
        (select count(*) from pres pr where pr.cree_par = p.id and pr.envoyee_le >= d and pr.envoyee_le < f) presentes,
        (select count(*) from etape_jalons j join cands c on c.user_id = j.candidat_id where c.responsable_id = p.id and j.recrute >= d and j.recrute < f) recrutes
      from public.emploi_profils p where p.role = 'admin' and (p_responsable is null or p.id = p_responsable)) x),
    'campagnes', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
      select ca.nom, ca.statut,
        (select count(*) from public.emploi_campagne_candidats cc where cc.campagne_id = ca.id) candidats,
        (select count(*) from public.emploi_campagne_candidats cc join etape_jalons j on j.candidat_id = cc.candidat_id where cc.campagne_id = ca.id and j.valide is not null) valides,
        (select count(*) from public.emploi_campagne_candidats cc join etape_jalons j on j.candidat_id = cc.candidat_id where cc.campagne_id = ca.id and j.presente is not null) presentes,
        (select count(*) from public.emploi_campagne_candidats cc join etape_jalons j on j.candidat_id = cc.candidat_id where cc.campagne_id = ca.id and j.recrute is not null) recrutes
      from public.emploi_campagnes ca where (p_campagne is null or ca.id = p_campagne)) x),
    'entreprises', (select coalesce(jsonb_agg(x order by x.presentes desc), '[]'::jsonb) from (
      select e.nom,
        (select count(*) from public.emploi_besoins b where b.entreprise_id = e.id and b.statut in ('ouvert', 'en_cours')) besoins_ouverts,
        (select count(*) from pres pr where pr.entreprise_id = e.id and pr.envoyee_le >= d and pr.envoyee_le < f) presentes,
        (select count(*) from pres pr where pr.entreprise_id = e.id and pr.statut = 'acceptee' and pr.reponse_le >= d and pr.reponse_le < f) acceptes,
        (select count(*) from pres pr where pr.entreprise_id = e.id and pr.statut = 'refusee' and pr.reponse_le >= d and pr.reponse_le < f) refuses,
        (select count(*) from public.emploi_dossiers dd where dd.entreprise_id = e.id and dd.statut in ('contrat_signe', 'integre', 'essai', 'actif')) recrutes
      from public.emploi_entreprises e where (p_entreprise is null or e.id = p_entreprise)) x
      where x.presentes > 0 or x.besoins_ouverts > 0 or x.recrutes > 0),
    'periode', jsonb_build_object('debut', p_debut, 'fin', p_fin)
  ) into r;
  return r;
end $$;

-- Droits d'exécution
do $$ declare f text; begin
  foreach f in array array[
    'private.emploi_auto_actif(text)', 'private.emploi_reglage_int(text, int)', 'private.emploi_etape_auto(uuid, text, text, text[])',
    'private.emploi_tache_auto(text, text, text, text, uuid, timestamptz, text, text, uuid, uuid)', 'private.emploi_nom(uuid)',
    'private.emploi_completion(uuid)', 'private.emploi_garde_candidat()', 'private.emploi_apres_candidat()',
    'private.emploi_demander_pieces_interne(uuid, text[], uuid)', 'private.emploi_apres_resultat()', 'private.emploi_apres_presentation()',
    'private.emploi_apres_entretien()', 'private.emploi_apres_piece()', 'private.emploi_apres_dossier()', 'private.emploi_maj_le()',
    'private.emploi_presentation_json(uuid)', 'private.emploi_exiger_admin()'] loop
    execute 'revoke execute on function ' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array[
    'public.emploi_admin_candidats()', 'public.emploi_changer_etape(uuid[], text, text)', 'public.emploi_attribuer(uuid[], uuid, text, uuid)',
    'public.emploi_envoyer_message(uuid[], text, text, text)', 'public.emploi_demander_documents(uuid[], text[])',
    'public.emploi_programmer_entretiens(uuid[], timestamptz, int, int, text, text, uuid, uuid)',
    'public.emploi_presenter(uuid[], uuid, uuid, jsonb, text, boolean)', 'public.emploi_presentation_statut(uuid, text, text)',
    'public.emploi_mes_presentations()', 'public.emploi_correspondances(uuid)', 'public.emploi_deposer_piece(uuid, text, text)',
    'public.emploi_verifier_piece(uuid, boolean, text)', 'public.emploi_mon_parcours()', 'public.emploi_message_lu(uuid)',
    'public.emploi_admin_responsables()', 'public.emploi_rapport(date, date, uuid, uuid, uuid, text)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
  -- Lien privé envoyé au client : lisible sans compte.
  revoke execute on function public.emploi_presentation_publique(uuid) from public;
  grant execute on function public.emploi_presentation_publique(uuid) to anon, authenticated;
  revoke execute on function public.emploi_repondre_presentation(uuid, text, text) from public;
  grant execute on function public.emploi_repondre_presentation(uuid, text, text) to anon, authenticated;
end $$;

-- ───────────────────────── Reprise de l'existant (une seule fois) ─────────────────────────
-- Chaque candidat déjà inscrit reçoit l'étape qui correspond à ce qu'il a déjà vécu. Rien n'est effacé.

do $$
begin
  if exists (select 1 from public.emploi_historique h where h.action = 'Reprise de l’existant') then return; end if;
  perform set_config('emploi.auto', 'on', true);
  update public.emploi_candidats c set etape = x.etape, etape_le = coalesce(c.maj_le, now())
  from (
    select c2.user_id, case
      when exists (select 1 from public.emploi_envois v join public.emploi_candidatures ca on ca.id = v.candidature_id where ca.candidat_id = c2.user_id and v.decision_entreprise = 'retenu') then 'accepte_client'
      when exists (select 1 from public.emploi_envois v join public.emploi_candidatures ca on ca.id = v.candidature_id where ca.candidat_id = c2.user_id and v.decision_entreprise = 'entretien') then 'attente_decision'
      when exists (select 1 from public.emploi_envois v join public.emploi_candidatures ca on ca.id = v.candidature_id where ca.candidat_id = c2.user_id) then 'presente_client'
      when exists (select 1 from public.emploi_candidatures ca where ca.candidat_id = c2.user_id and ca.statut in ('qualifiee', 'retenue')) then 'valide'
      when exists (select 1 from public.emploi_candidatures ca where ca.candidat_id = c2.user_id and ca.statut = 'entretien') then 'entretien_a_programmer'
      when exists (select 1 from public.emploi_resultats r where r.candidat_id = c2.user_id and r.termine_le is not null) then 'tests_termines'
      when exists (select 1 from public.emploi_candidatures ca where ca.candidat_id = c2.user_id and ca.statut = 'a_appeler') then 'verification'
      when c2.cv_chemin is not null then 'verification'
      else 'inscription_recue' end etape
    from public.emploi_candidats c2
  ) x
  where x.user_id = c.user_id;
  -- L'historique note l'étape de départ (le déclencheur a déjà noté les changements, on complète pour ceux restés à « Inscription reçue »).
  update public.emploi_historique h set action = 'Reprise de l’existant', auto = true
   where h.type = 'etape' and h.le >= now() - interval '1 minute' and h.par is null;
  insert into public.emploi_historique (candidat_id, type, nouveau, action, auto)
  select c.user_id, 'etape', c.etape, 'Reprise de l’existant', true from public.emploi_candidats c
  where not exists (select 1 from public.emploi_historique h where h.candidat_id = c.user_id);
  perform set_config('emploi.auto', '', true);
end $$;
