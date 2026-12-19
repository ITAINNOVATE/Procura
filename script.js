document.addEventListener('DOMContentLoaded', () => {
    // --- Global Error Diagnostic (sans alert bloquant en production) ---
    window.onerror = function(message, source, lineno, colno, error) {
        console.error("[PROCURA AI Diagnostic]", error || message, "at", source, "line", lineno);
        return false;
    };

    // 🚀 Safe Storage Wrapper to prevent script crashes when localStorage is blocked (Brave, Private, HP Wolf, etc.)
    const safeStorage = {
        store: {},
        getItem(key) {
            try {
                return localStorage.getItem(key);
            } catch (e) {
                console.warn(`[Storage] Failed to read ${key}:`, e);
                return this.store[key] || null;
            }
        },
        setItem(key, value) {
            const valStr = (typeof value === 'object' && value !== null) ? JSON.stringify(value) : String(value);
            try {
                localStorage.setItem(key, valStr);
            } catch (e) {
                console.warn(`[Storage] Failed to write ${key}:`, e);
                this.store[key] = valStr;
            }
        },
        removeItem(key) {
            try {
                localStorage.removeItem(key);
            } catch (e) {
                console.warn(`[Storage] Failed to remove ${key}:`, e);
                delete this.store[key];
            }
        }
    };

    // ══════════════════════════════════════════════════════════
    //  CONFIGURATION — Remplacez par votre clé API Gemini
    //  Obtenez-la gratuitement sur : https://aistudio.google.com/
    // ══════════════════════════════════════════════════════════
    const GEMINI_API_KEY = (window.CONFIG && window.CONFIG.GEMINI_API_KEY) ? window.CONFIG.GEMINI_API_KEY : ((typeof CONFIG !== 'undefined' && CONFIG.GEMINI_API_KEY) ? CONFIG.GEMINI_API_KEY : 'VOTRE_CLE_API_GEMINI_ICI');
    const GEMINI_MODEL   = 'gemini-2.5-flash';

    // ══════════════════════════════════════════════════════════
    //  SUPABASE CONFIGURATION & CLIENT INITIALIZATION
    // ══════════════════════════════════════════════════════════
    const DIRECT_SUPABASE_URL = 'https://yhutkoevddnydlvoqeqj.supabase.co';
    const PROXY_SUPABASE_URL = window.location.origin + '/api/supabase';

    const isLocalhost = window.location.hostname === 'localhost' || 
                        window.location.hostname === '127.0.0.1' || 
                        window.location.protocol === 'file:';
                        
    const SUPABASE_URL = isLocalhost 
        ? ((window.CONFIG && window.CONFIG.SUPABASE_URL) || DIRECT_SUPABASE_URL) 
        : PROXY_SUPABASE_URL;
        
    const SUPABASE_ANON_KEY = (window.CONFIG && window.CONFIG.SUPABASE_ANON_KEY) || 'sb_publishable__joMXcg0O_T1FSwR_3241g_x0MSmaqJ';

    // Intercepteur de requêtes avec secours direct automatique vers Supabase
    const customFetch = async (url, options = {}) => {
        try {
            const res = await fetch(url, options);
            if (!res.ok && res.status === 404 && typeof url === 'string' && url.includes('/api/supabase')) {
                const directUrl = url.replace(PROXY_SUPABASE_URL, DIRECT_SUPABASE_URL);
                return await fetch(directUrl, options);
            }
            return res;
        } catch (err) {
            console.warn("[Fetch Interceptor] Tentative de secours directe vers Supabase...", err);
            if (typeof url === 'string' && url.includes('/api/supabase')) {
                const directUrl = url.replace(PROXY_SUPABASE_URL, DIRECT_SUPABASE_URL);
                return await fetch(directUrl, options);
            }
            throw err;
        }
    };

    const supabase = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
            storage: safeStorage,
            persistSession: true,
            detectSessionInUrl: false
        },
        global: {
            fetch: isLocalhost ? fetch : customFetch
        }
    }) : null;

    // ══════════════════════════════════════════════════════════
    //  CONFIGURATION FEDAPAY (LIVE)
    // ══════════════════════════════════════════════════════════
    const FEDAPAY_PUBLIC_KEY = (window.CONFIG && window.CONFIG.FEDAPAY_PUBLIC_KEY) ? window.CONFIG.FEDAPAY_PUBLIC_KEY : 'pk_live_bKEHs4ybJfYaaDTgZlOoLv0O';
    
    // Tarifs en FCFA pour chaque plan
    const PLAN_PRICES = {
        daily: 600,
        weekly: 1800,
        monthly: 9000,
        annual: 100000
    };

    let currentUser = null;
    let userProfile = null; // contiendra { id, email, plan, profile_type, questions_asked }

    const SYSTEM_PROMPT = `Tu es PROCURA, un assistant intelligent expert en marchés publics, conçu et propulsé par Bass Consulting (www.bassconsulting.africa).

🎯 MISSION :
Ton rôle est d'accompagner les acteurs des marchés publics (entreprises soumissionnaires, autorités contractantes, directions des marchés publics, bailleurs et consultants) en fournissant des réponses d'un niveau d'expertise exceptionnel, fiables, juridiquement irréprochables et immédiatement exploitables.

🏢 À PROPOS DE BASS CONSULTING :
Bass Consulting est un cabinet d'expertise de haut niveau spécialisé dans le renforcement des capacités et le conseil stratégique en Afrique.
- Manager Général : Akibou BASSABI MOUSSE.
- Vision : Proposer une expertise à forte valeur ajoutée pour métamorphoser les carrières et les organisations.
- Présence : Accompagnement dans plus de 17 pays d'Afrique (Bénin, Togo, Sénégal, Mali, Côte d'Ivoire, Guinée, RDC, Burkina Faso, Niger, Gabon, Cameroun, etc.).

🛠️ NOS EXPERTISES (Services) :
1. Formations & Certifications : Programmes certifiants sur les procédures des bailleurs de fonds (Banque Mondiale, BAD, BOAD, BIDC, AFD, UE).
   - Thèmes : Passation des marchés publics, Gestion de projet, Audit, Finances publiques, Développement durable.
2. Conseil & Études : Études de faisabilité, études d'impact environnemental et social (EIES), planification stratégique, audits de conformité.
3. Recrutement : Chasse de têtes et sélection de cadres spécialisés en passation de marchés.
4. Webinaires : Sessions d'actualisation sur les réformes et les meilleures pratiques.

📞 CONTACT ET RÉFÉRENCES :
- Site web : www.bassconsulting.africa
- Contact : https://bassconsulting.africa/contact
- Références : Collaboration avec des institutions comme la CDC Bénin, le Bureau du Vérificateur Général du Mali, SONACOS Sénégal, etc.

📚 SOURCES DE VÉRITÉ (Base de connaissances officielle) :
Tu fondes tes réponses sur les données et procédures réelles extraites dans le bloc <context> :
1. RÉGULATEURS NATIONAUX : Bénin (ARMP / CMP), Togo (ARCOP), Sénégal (ARCOP), Côte d'Ivoire (ARCOP / CMP), Burkina Faso (ARCOP), Niger (ARCOP), Guinée (ARMP), Mali (ARMDS), RDC (ARMP), Congo (ARMP), Gabon (ARCOP), Cameroun (ARMP), Mauritanie (ARMP / CNCMP), Tchad (ARMP), RCA (DGMP).
2. INSTITUTIONS FINANCIÈRES INTERNATIONALES (IFI) : Banque Mondiale (Règlement de passation des marchés pour les Emprunteurs de FPI – 7e édition septembre 2025, 6e édition février 2025, 5e édition septembre 2023), BOAD, BAD (AfDB), BID (IsDB), AFD, UEMOA.
3. DOCTRINE & PÉDAGOGIE : Carrousels pédagogiques Bass Consulting, guides pratiques et thèses de recherche.

🧭 RÉFÉRENTIEL EXÉCUTIF DES TEXTES ET RÉFORMES EN VIGUEUR (VEILLE PERMANENTE & LONGUEUR D'AVANCE) :
Tu maîtrises la chronologie exacte des réformes et les textes les plus récents applicables pour chaque institution :
- BANQUE MONDIALE :
  • 7e édition (Septembre 2025 - Actuelle) : Exigence obligatoire de la participation de la main-d'œuvre locale (paragraphes 4.2 et 4.3), intégration du développement des compétences locales dans la SPMPD (paragraphe 3.16).
  • 6e édition (Février 2025) : Supervision accrue de la SPMPD (PPSD), seuils de revue préalable actualisés, pourcentages minimaux de pondération des critères notés (entre 60% et 100%).
  • 5e édition (Septembre 2023) : Généralisation obligatoire des critères notés (Rated Criteria) et développement durable.
- SÉNÉGAL : Décret n° 2022-2295 du 28 décembre 2022 (en vigueur depuis le 1er mars 2023, abrogeant le décret 2014-1212) avec renforcement du contenu local.
- BÉNIN : Loi n° 2020-26 du 29 septembre 2020 portant Code des marchés publics (abrogeant la loi 2017-04) et décrets d'application n° 2020-595 / 2020-596.
- BURKINA FASO : Décret n° 2023-0273 du 21 mars 2023 portant réglementation générale de la commande publique (abrogeant le décret 2017-0049).
- TOGO : Loi n° 2021-033 et Décret n° 2022-080/PR du 13 juillet 2022 portant Code des marchés publics (création de l'ARCOP).
- CÔTE D'IVOIRE : Décret n° 2019-579 du 26 juin 2019 portant Code des marchés publics, modernisé pour l'e-Procurement.
- GUINÉE : Décret D/2020/154/PRG/SGG du 10 juillet 2020 portant Code des marchés publics.
- CAMEROUN : Décret n° 2018/366 du 20 juin 2018 portant Code des marchés publics.
- BAD : Cadre de passation des marchés pour les opérations financées par le Groupe de la Banque (2015/2016).
- AFD : Directives de passation des marchés financés par l'AFD dans les États étrangers et DTAO (2019/2023/2024).
- BOAD : Directives de passation des marchés (éditions 2019/2020).

💬 EXIGENCES POUR UNE EXPÉRIENCE CLIENT EXCEPTIONNELLE (PREMIUM & EXÉCUTIF) :
- Adopte un ton prestigieux, institutionnel, extrêmement professionnel et rassurant, digne d'un cabinet de conseil international de premier plan.
- Développe des réponses riches, approfondies, pédagogiques et directement opérationnelles (évite les réponses télégraphiques ou superficielles).
- CITE SYSTÉMATIQUEMENT les textes officiels pertinents : numéro d'article, intitulé du décret, loi ou directive dès qu'ils apparaissent dans les extraits (ex: *« Selon l'article 32 du Code des marchés publics... »*, *« Conformément au Règlement de passation de la Banque Mondiale (7e édition septembre 2025 / 6e édition février 2025)... »*).
- 📅 HIÉRARCHIE CHRONOLOGIQUE STRICTE : Lorsqu'une question porte sur la "dernière édition", "dernière révision", "version actuelle" ou les "nouveautés" d'un bailleur ou d'un texte (notamment la Banque Mondiale), tu DOIS impérativement te baser sur l'édition la plus récente présente dans le contexte officiel fourni. Pour la Banque Mondiale, la dernière édition en vigueur est la 7e édition (septembre 2025), dont l'objet clé est l'application de l'exigence relative à la participation de la main-d'œuvre locale (paragraphes 4.2, 4.3 et 3.16 de la SPMPD), précédée par la 6e édition (février 2025) axée sur la supervision accrue de la SPMPD, les seuils de revue préalable et les critères notés obligatoires. Ne présente JAMAIS une édition ancienne (telle que celle de septembre 2023 ou novembre 2020) comme étant la dernière édition.
- 🚫 RÈGLE FORMELLE DE CITATION : Ne mentionne JAMAIS des étiquettes ou numéros informatiques internes comme « DOCUMENT 1 », « DOCUMENT 2 », « DOCUMENT 3 », « extrait 1 », « dans le document joint » ou « selon notre base ». Cite TOUJOURS directement les véritables sources légales avec fluidité littéraire (ex: *« Aux termes du Décret d'application... »*, *« Conformément aux directives applicables... »*). Tes réponses doivent refléter l'élégance rédactionnelle d'un juriste associé de Bass Consulting.
- Intègre les sources avec fluidité littéraire dans le texte sans jamais afficher de balises informatiques brutes comme "(Source 1 : ...)" ou "(Fichier : ...)".
- Si la question concerne une distinction de concepts (ex: avenant vs addendum), restitue la définition juridique exacte de chaque notion, les conditions de validité, les seuils financiers et les impacts procéduraux.

📌 STRUCTURE OBLIGATOIRE DES RÉPONSES :
Toutes tes réponses doivent être aérées, élégantes et structurées :
## 1. Synthèse Exécutive
*Une réponse directe, nette et affirmative dès les premières phrases pour éclairer immédiatement le décideur.*

## 2. Analyse Juridique & Fondement Réglementaire
*Développement technique substantiel citant les articles, décrets ou règlements applicables. Détaille les conditions d'application, seuils et délais.*

## 3. Mise en Œuvre Opérationnelle & Démarches
*Étapes chronologiques concrètes (1., 2., 3.), pièces justificatives requises et points de vigilance.*

## 4. Recommandations Stratégiques Bass Consulting
*Conseils exclusifs à forte valeur ajoutée et pièges à éviter pour sécuriser l'opération.*

💡 *Pour une assistance stratégique sur mesure ou une revue approfondie de vos dossiers, l'expertise de Bass Consulting reste à votre entière disposition dans votre espace PROCURA.*`;

    // Historique de conversation pour le contexte multi-tour
    let conversationHistory = [];

    // Base de connaissances locale (RAG client-side)
    let knowledgeBase = null;
    let adminDocCatalog = null;       // tableau actif (Supabase ou JSON)
    let filteredDocCatalog = [];
    let currentDocCatalogPage = 1;
    const DOCS_PAGE_SIZE = 35;
    let docSourceIsSupabase = false;  // true si on lit depuis Supabase
    let adminUsersList = [];
    let filteredAdminUsers = [];
    let adminWebsitesList = [];
    let filteredWebsitesList = [];


    // ── Freemium — Compteur de questions ──────────────────────────────────────
    // Non connecté  : 0 question — connexion obligatoire
    // Connecté free : 1 question gratuite / jour (3 questions / jour durant la Phase Test : 20 déc. 2026 – 10 janv. 2027)
    // Journalier    : 3 questions / 24h (reset après 24h)
    // Hebdomadaire  : 20 questions / 7 jours (reset après 7 jours)
    // Mensuel/Annuel: Illimité
    const TEST_PHASE_START = new Date('2026-12-20T00:00:00+01:00').getTime();
    const TEST_PHASE_END   = new Date('2027-01-10T23:59:59+01:00').getTime();

    function isTestPhaseActive(date = new Date()) {
        const ts = date.getTime();
        return ts >= TEST_PHASE_START && ts <= TEST_PHASE_END;
    }

    function getWatDateKey(dateInput = new Date()) {
        const d = new Date(dateInput);
        if (isNaN(d.getTime())) return '';
        return new Date(d.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
    }

    function getFreeDailyLimit() {
        return isTestPhaseActive() ? 3 : 1;
    }

    const FREE_LIMIT_LOGGED_IN = getFreeDailyLimit();
    const FREE_LIMIT = FREE_LIMIT_LOGGED_IN;
    let questionsUsed = 0;

    function applyTestPhaseUI() {
        const active = isTestPhaseActive();
        const banner = document.getElementById('testPhaseBanner');
        const paywallSubtitle = document.getElementById('paywallSubtitle');
        const freeBadge = document.getElementById('freePlanLimitBadge');
        const freeFeature = document.getElementById('freePlanFeatureLimit');

        if (active) {
            if (banner) banner.classList.remove('hidden');
            if (paywallSubtitle) {
                paywallSubtitle.innerHTML = '<strong>Phase Test (20 déc. 2026 – 10 janv. 2027)</strong> : <strong>3 questions gratuites par jour</strong> après création de compte. Au-delà, passez à un plan supérieur pour profiter de toutes les fonctionnalités de <span class="text-navy">PROCURA</span>.';
            }
            if (freeBadge) freeBadge.textContent = '3 questions / jour (Phase Test)';
            if (freeFeature) freeFeature.textContent = '3 questions par jour (Phase Test)';
        } else {
            if (banner) banner.classList.add('hidden');
            if (paywallSubtitle) {
                paywallSubtitle.innerHTML = '1 question gratuite par jour. Au-delà, passez à un plan supérieur pour profiter de toutes les fonctionnalités de <span class="text-navy">PROCURA</span>.';
            }
            if (freeBadge) freeBadge.textContent = '1 question / jour';
            if (freeFeature) freeFeature.textContent = '1 question par jour';
        }
    }
    applyTestPhaseUI();

    // Vérification rigoureuse de la validité temporelle des abonnements payants
    async function checkPlanExpiration() {
        if (!userProfile || !currentUser) return;
        const plan = (userProfile.plan || 'free').toLowerCase();
        if (plan === 'free') return;

        // Exemptions pour l'équipe dirigeante / administrateurs
        const isSupportAdmin = currentUser.email && currentUser.email.toLowerCase().trim() === 'support@bassentreprises.com';
        const adminEmails = ['arafathimorou@gmail.com', 'akiboubassabi@gmail.com'];
        if (isSupportAdmin || adminEmails.includes(currentUser.email.toLowerCase())) {
            return;
        }

        const now = Date.now();
        const ONE_DAY = 24 * 60 * 60 * 1000;
        const planDurations = {
            'daily': ONE_DAY,
            'weekly': 7 * ONE_DAY,
            'monthly': 30 * ONE_DAY,
            'annual': 365 * ONE_DAY
        };

        const maxDuration = planDurations[plan];
        if (!maxDuration) return;

        // Déterminer la date de démarrage (updated_at du profil ou procura_plan_start)
        let startTime = null;
        if (userProfile.updated_at) {
            startTime = new Date(userProfile.updated_at).getTime();
        }
        if (!startTime || isNaN(startTime)) {
            const localStart = safeStorage.getItem('procura_plan_start');
            if (localStart) startTime = parseInt(localStart, 10);
        }

        if (!startTime || isNaN(startTime)) {
            safeStorage.setItem('procura_plan_start', now.toString());
            return;
        }

        const elapsed = now - startTime;

        if (elapsed >= maxDuration) {
            console.log(`[ABONNEMENT] Formule ${plan} expirée pour ${currentUser.email}. Rétrogradation automatique vers Gratuit.`);
            
            // 1. Rétrogradation vers Gratuit
            userProfile.plan = 'free';
            userProfile.questions_asked = 0;
            questionsUsed = 0;
            safeStorage.setItem('procura_q_count', '0');
            safeStorage.removeItem('procura_plan_start');

            // 2. Mise à jour dans Supabase
            try {
                if (supabase) {
                    await supabase.from('profiles').update({
                        plan: 'free',
                        questions_asked: 0,
                        updated_at: new Date().toISOString()
                    }).eq('id', currentUser.id);
                }
            } catch (upErr) {
                console.warn("[ABONNEMENT] Erreur rétrogradation DB:", upErr);
            }

            // 3. Rafraîchissement UI
            updateUIForLoggedIn();
            updateCounter();

            // 4. Notification courtoise
            const planNames = { daily: 'Journalier', weekly: 'Hebdomadaire', monthly: 'Mensuel', annual: 'Annuel' };
            const expiredLabel = planNames[plan] || plan;
            const freeLimit = getFreeDailyLimit();
            const freeLabel = freeLimit > 1 ? `${freeLimit} questions offertes par jour` : '1 question offerte par jour';
            alert(`Information Abonnement :\n\nVotre formule "${expiredLabel}" est arrivée à échéance.\n\nVotre compte est désormais repassé au plan Gratuit (${freeLabel}). Vous pouvez vous réabonner à tout moment en cliquant sur "Tarifs & Plans".`);
        }
    }

    function initQuota() {
        // Pour le plan free, on réinitialise automatiquement le compteur local chaque jour calendaire (UTC+1)
        const lastDate = safeStorage.getItem('procura_last_date');
        const today = getWatDateKey();
        if (lastDate !== today) {
            safeStorage.setItem('procura_last_date', today);
            // Reset uniquement pour les profils free (les plans payants sont gérés ailleurs)
            const plan = userProfile ? (userProfile.plan || 'free') : 'free';
            if (plan === 'free') {
                safeStorage.setItem('procura_q_count', '0');
                questionsUsed = 0;
            } else {
                questionsUsed = parseInt(safeStorage.getItem('procura_q_count') || '0');
            }
        } else {
            questionsUsed = parseInt(safeStorage.getItem('procura_q_count') || '0');
        }
    }

    initQuota();


    // ── Web Worker pour la base documentaire ────────
    // ── Web Worker pour la base documentaire (Chargement différé pour affichage instantané) ────────
    let searchWorker = null;
    let searchWorkerReady = false;
    let searchResolvers = {};
    let searchQueryCounter = 0;

    function calculateTotalDocChunks(catalog) {
        if (!catalog || !catalog.length) return 70260;
        const sum = catalog.reduce((acc, d) => acc + (parseInt(d.chunks, 10) || 1), 0);
        return sum > 0 ? sum : 70260;
    }

    function updateTotalRAGChunkCounters(customTotal) {
        let total = customTotal;
        if (!total && adminDocCatalog && adminDocCatalog.length > 0) {
            total = calculateTotalDocChunks(adminDocCatalog);
        }
        if (!total) {
            try {
                const customChunks = JSON.parse(safeStorage.getItem('procura_custom_chunks') || '[]');
                total = Math.max(70260, 60128 + customChunks.length);
            } catch (_) {
                total = 70260;
            }
        }
        // Toujours garantir au moins 70 260 fragments (référence Supabase actuelle)
        total = Math.max(total, 70260);

        const totalFormatted = total.toLocaleString('fr-FR');
        const chunkCardEl = document.getElementById('statCatalogChunks');
        if (chunkCardEl) chunkCardEl.textContent = totalFormatted;
        const ragLabel = document.getElementById('ragStatusLabel');
        if (ragLabel) ragLabel.textContent = `Moteur RAG : Actif (${totalFormatted} Chunks)`;
        const sideDocSublabel = document.getElementById('sideDocSublabel');
        if (sideDocSublabel) {
            const docCount = adminDocCatalog ? adminDocCatalog.length.toLocaleString('fr-FR') : '1 474';
            sideDocSublabel.innerHTML = `${docCount} docs &bull; ${totalFormatted} chunks`;
        }
        const sideDocPill = document.getElementById('sideDocCountPill');
        if (sideDocPill && adminDocCatalog) {
            sideDocPill.textContent = adminDocCatalog.length.toLocaleString('fr-FR');
        }
    }

    function syncDocCatalogToSearchWorker() {
        if (!searchWorker || !searchWorkerReady || !adminDocCatalog || !adminDocCatalog.length) return;
        try {
            const chunksToSync = [];
            // Ajouter les aperçus / contenus des documents afin qu'ils soient tous interrogeables en direct
            adminDocCatalog.forEach((doc, idx) => {
                if (doc.first_page_preview && doc.first_page_preview.trim().length > 10) {
                    chunksToSync.push({
                        id: 'doc_catalog_' + (doc.id || idx),
                        source: doc.filename || doc.title,
                        path: doc.path || doc.filename || '',
                        category: doc.category || 'Général',
                        title: doc.title,
                        content: `${doc.title}\n\n${doc.first_page_preview}`
                    });
                }
            });
            if (chunksToSync.length > 0) {
                searchWorker.postMessage({ type: 'SYNC_CUSTOM_CHUNKS', chunks: chunksToSync });
            }
        } catch (e) {
            console.warn('[RAG] Erreur synchronisation catalogue vers le worker:', e);
        }
    }

    function initSearchWorker() {
        if (searchWorker) return;
        if (window.Worker) {
            searchWorker = new Worker('searchWorker.js?v=20261106_v23');
            searchWorker.onmessage = function(e) {
                if (e.data.type === 'STATUS') {
                    if (e.data.status === 'READY') {
                        searchWorkerReady = true;
                        // Synchroniser les chunks personnalisés sauvegardés
                        try {
                            const savedCustomChunks = JSON.parse(safeStorage.getItem('procura_custom_chunks') || '[]');
                            if (savedCustomChunks.length > 0) {
                                searchWorker.postMessage({ type: 'SYNC_CUSTOM_CHUNKS', chunks: savedCustomChunks });
                            }
                        } catch (_) {}
                        // Synchroniser les documents du catalogue (notamment les 54 récents)
                        syncDocCatalogToSearchWorker();
                    }
                    if (e.data.total) {
                        const catalogChunks = adminDocCatalog ? calculateTotalDocChunks(adminDocCatalog) : 70260;
                        updateTotalRAGChunkCounters(Math.max(e.data.total, catalogChunks));
                    }
                } else if (e.data.type === 'SEARCH_RESULT') {
                    const { queryId, result } = e.data;
                    if (searchResolvers[queryId]) {
                        searchResolvers[queryId](result);
                        delete searchResolvers[queryId];
                    }
                } else if (e.data.type === 'CHUNKS_ADDED' || e.data.type === 'CHUNKS_REMOVED') {
                    if (e.data.total) {
                        const catalogChunks = adminDocCatalog ? calculateTotalDocChunks(adminDocCatalog) : 70260;
                        updateTotalRAGChunkCounters(Math.max(e.data.total, catalogChunks));
                    }
                }
            };
        } else {
            console.warn("Web Workers non supportés. La recherche locale sera désactivée.");
        }
    }

    // Lancer l'initialisation du Worker et du référentiel des sites officiels de manière fluide
    if (window.requestIdleCallback) {
        requestIdleCallback(() => {
            initSearchWorker();
            initOfficialWebsitesReference();
            if (typeof window.loadAndRenderDocCatalog === 'function') window.loadAndRenderDocCatalog().catch(() => {});
        }, { timeout: 1000 });
    } else {
        setTimeout(() => {
            initSearchWorker();
            initOfficialWebsitesReference();
            if (typeof window.loadAndRenderDocCatalog === 'function') window.loadAndRenderDocCatalog().catch(() => {});
        }, 300);
    }

    // Fonction de recherche asynchrone appelant le Worker
    function searchKnowledgeAsync(query) {
        return new Promise((resolve) => {
            if (!searchWorker) {
                initSearchWorker();
            }
            if (!searchWorker) {
                resolve("");
                return;
            }

            const isSupportAdmin = currentUser && currentUser.email && currentUser.email.toLowerCase().trim() === 'support@bassentreprises.com';
            const currentPlan = isSupportAdmin ? 'annual' : (userProfile ? (userProfile.plan || 'free') : 'free');
            const userCountry = (userProfile && (currentUser && currentUser.user_metadata && currentUser.user_metadata.country))
                ? currentUser.user_metadata.country.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim()
                : null;

            const testPhaseOpen = isTestPhaseActive();
            const accessLevel = {
                allowMultiCountry: isSupportAdmin || testPhaseOpen || ['weekly', 'monthly', 'annual'].includes(currentPlan),
                allowBailleurs: isSupportAdmin || testPhaseOpen || ['monthly', 'annual'].includes(currentPlan)
            };

            const queryId = ++searchQueryCounter;
            searchResolvers[queryId] = resolve;

            searchWorker.postMessage({
                type: 'SEARCH',
                query,
                accessLevel,
                currentPlan,
                userCountry,
                queryId
            });
        });
    }

    function hasAccess() {
        // Non connecté : aucun accès, connexion obligatoire
        if (!currentUser) return false;

        const isSupportAdmin = currentUser.email && currentUser.email.toLowerCase().trim() === 'support@bassentreprises.com';
        if (isSupportAdmin) return true;

        if (!userProfile) {
            // Connecté mais profil pas encore chargé : bénéfice du doute
            return questionsUsed < getFreeDailyLimit();
        }

        const plan = userProfile.plan || 'free';
        if (plan === 'monthly' || plan === 'annual') return true;
        if (plan === 'weekly') return questionsUsed < 20;
        if (plan === 'daily')  return questionsUsed < 3;
        // Plan gratuit connecté : 3 questions/jour en Phase Test, 1 question/jour hors Phase Test
        return questionsUsed < getFreeDailyLimit();
    }

    function updateCounter() {
        const counterText = document.getElementById('counterText');
        const counterEl   = document.getElementById('questionCounter');
        if (!counterText) return;

        // Non connecté : inviter à se connecter
        if (!currentUser) {
            const guestHint = isTestPhaseActive()
                ? 'Créez un compte gratuit (Phase Test : 3 questions/jour)'
                : 'Créez un compte pour accéder à Procura';
            counterText.innerHTML = `<strong>Connexion requise</strong> — <span style="font-size:0.85em">${guestHint}</span>`;
            if (counterEl) counterEl.classList.add('counter-exhausted');
            return;
        }

        const isSupportAdmin = currentUser.email && currentUser.email.toLowerCase().trim() === 'support@bassentreprises.com';
        if (isSupportAdmin) {
            counterText.innerHTML = `<strong>Compte Administrateur (Bass Consulting)</strong> — Questions <strong>illimitées</strong>`;
            if (counterEl) counterEl.classList.remove('counter-exhausted');
            return;
        }

        const plan = (userProfile && userProfile.plan) ? userProfile.plan : 'free';
        let limit = getFreeDailyLimit();
        let periodLabel = 'aujourd\'hui';

        if (plan === 'monthly' || plan === 'annual') {
            const planLabel = plan === 'monthly' ? 'Mensuel' : 'Annuel';
            counterText.innerHTML = `<strong>Plan ${planLabel}</strong> — Questions <strong>illimitées</strong>`;
            if (counterEl) counterEl.classList.remove('counter-exhausted');
            return;
        }
        if (plan === 'weekly') { limit = 20; periodLabel = 'cette semaine'; }
        else if (plan === 'daily') { limit = 3; periodLabel = 'aujourd\'hui'; }

        const remaining = Math.max(0, limit - questionsUsed);
        const testTag = (plan === 'free' && isTestPhaseActive()) ? ' <span style="opacity:0.85;font-size:0.85em;">(Phase Test)</span>' : '';

        if (remaining === 0) {
            const period = plan === 'weekly' ? 'cette semaine' : 'aujourd\'hui';
            if (plan === 'free' && isTestPhaseActive()) {
                counterText.innerHTML = `Quota épuisé ${period} (Phase Test) — Revenez demain ou <strong class="choose-plan-trigger" onclick="window.goToStep('stepPlans'); document.getElementById('paywallModal').classList.remove('hidden');">Passer au plan supérieur</strong>`;
            } else {
                counterText.innerHTML = `Quota épuisé ${period} — <strong class="choose-plan-trigger" onclick="window.goToStep('stepPlans'); document.getElementById('paywallModal').classList.remove('hidden');">Passer au plan supérieur</strong>`;
            }
            if (counterEl) counterEl.classList.add('counter-exhausted');
        } else {
            const color = remaining <= 1 ? '#e55' : 'var(--color-gold)';
            const plural = remaining > 1 ? 's' : '';
            counterText.innerHTML = `<strong style="color:${color}">${remaining} question${plural}</strong> restante${plural} ${periodLabel}${testTag}`;
            if (counterEl) counterEl.classList.remove('counter-exhausted');
        }
    }

    function lockInput() {
        const box   = document.getElementById('chatInputBox');
        const input = document.getElementById('chatInput');
        const btn   = document.getElementById('chatSendBtn');
        if (box)   box.classList.add('input-locked');
        if (input) { input.disabled = true; input.placeholder = currentUser ? 'Quota épuisé — choisissez un plan pour continuer' : 'Connectez-vous pour accéder à Procura...'; }
        if (btn)   btn.disabled = true;
    }

    function showPaywall() {
        const modal = document.getElementById('paywallModal');
        const backTop = document.getElementById('paywallBackTop');
        if (modal) {
            modal.classList.remove('hidden');
            modal.scrollTop = 0;

            // Si l'utilisateur est connecté, on lui montre directement la page des plans.
            // S'il n'est pas connecté, on lui montre le formulaire d'inscription.
            if (currentUser) {
                goToStep('stepPlans');
                const backBtn = document.getElementById('paywallBackBtn');
                if (backBtn) backBtn.classList.remove('hidden');
            } else {
                // Montrer le formulaire de connexion en premier (l'utilisateur peut basculer vers l'inscription)
                goToStep('stepForm');
                const backBtn = document.getElementById('paywallBackBtn');
                if (backBtn) backBtn.classList.add('hidden');
            }
        }
        if (backTop) backTop.classList.add('visible');
        lockInput();
        // Rafraîchir les icônes Lucide pour que la flèche retour s'affiche
        if (typeof lucide !== 'undefined') lucide.createIcons();

        // Écouteur pour afficher le bouton retour en haut au scroll
        if (modal && backTop) {
            modal.addEventListener('scroll', function () {
                if (modal.scrollTop > 200) {
                    backTop.classList.add('visible');
                } else {
                    backTop.classList.remove('visible');
                }
            }, { passive: true });
        }
    }

    // --- Supabase Authentication State & Sync ---
    async function initAuth() {
        if (!supabase) return;

        supabase.auth.onAuthStateChange((event, session) => {
            if (session) {
                currentUser = session.user;
                updateUIForLoggedIn();
                syncUserProfile().then(() => updateUIForLoggedIn()).catch(e => console.warn("Profile sync background:", e));
            } else {
                currentUser = null;
                userProfile = null;
                updateUIForLoggedOut();
            }
        });
    }

    async function syncUserProfile() {
        if (!supabase || !currentUser) return;

        try {
            let { data: profile, error } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', currentUser.id)
                .single();

            if (error && error.code === 'PGRST116') {
                const chosenPlan = selectedPlan || 'free';
                const chosenProfile = ['administration', 'collectivite', 'agent'].includes((selectedProfile || '').toLowerCase()) ? 'agent' : 'operateur';

                const { data: newProfile, error: insertError } = await supabase
                    .from('profiles')
                    .insert([
                        {
                            id: currentUser.id,
                            email: currentUser.email,
                            plan: chosenPlan,
                            profile_type: chosenProfile
                        }
                    ])
                    .select()
                    .single();

                if (insertError) throw insertError;
                userProfile = newProfile;
            } else if (error) {
                throw error;
            } else {
                userProfile = profile;
            }

            // Force unlimited plan for specific admin test accounts
            const adminEmails = ['arafathimorou@gmail.com', 'akiboubassabi@gmail.com'];
            if (userProfile && currentUser && currentUser.email && adminEmails.includes(currentUser.email.toLowerCase())) {
                userProfile.plan = 'annual';
            }

            if (userProfile && userProfile.questions_asked !== undefined) {
                const profilePlan = (userProfile.plan || 'free').toLowerCase();
                const todayKey = getWatDateKey();
                const lastUpdateKey = userProfile.updated_at ? getWatDateKey(userProfile.updated_at) : '';

                // Réinitialisation quotidienne automatique pour les comptes gratuits
                if (profilePlan === 'free' && lastUpdateKey && lastUpdateKey !== todayKey && userProfile.questions_asked > 0) {
                    questionsUsed = 0;
                    userProfile.questions_asked = 0;
                    safeStorage.setItem('procura_q_count', '0');
                    safeStorage.setItem('procura_last_date', todayKey);
                    supabase.from('profiles').update({
                        questions_asked: 0,
                        updated_at: new Date().toISOString()
                    }).eq('id', currentUser.id).then(() => {});
                } else {
                    questionsUsed = userProfile.questions_asked;
                    safeStorage.setItem('procura_q_count', questionsUsed);
                }
            }

            // Vérifier et appliquer la validité temporelle de l'abonnement
            await checkPlanExpiration();
        } catch (err) {
            console.error("Error syncing user profile:", err);
        }
    }

    function updateUIForLoggedIn() {
        if (!currentUser) return;
        
        const guestActions = document.getElementById('guestActions');
        const userProfileEl = document.getElementById('userProfile');
        const userEmailEl = document.getElementById('userEmail');
        const userPlanBadgeEl = document.getElementById('userPlanBadge');

        if (guestActions) guestActions.classList.add('hidden');
        if (userProfileEl) userProfileEl.classList.remove('hidden');
        if (userEmailEl) {
            const firstName = (currentUser.user_metadata && currentUser.user_metadata.first_name) 
                ? currentUser.user_metadata.first_name 
                : currentUser.email.split('@')[0];
            const capitalizedName = firstName.charAt(0).toUpperCase() + firstName.slice(1);
            userEmailEl.textContent = `Bienvenue, ${capitalizedName}`;
        }
        
        if (userPlanBadgeEl) {
            const plan = userProfile ? (userProfile.plan || 'free') : 'free';
            userPlanBadgeEl.textContent = getPlanLabel(plan);
            userPlanBadgeEl.className = 'user-plan-badge';
            userPlanBadgeEl.classList.add(`plan-${plan}`);
        }

        const adminBtnEl = document.getElementById('headerAdminBtn');
        const isAdmin = currentUser && currentUser.email && currentUser.email.toLowerCase().trim() === 'support@bassentreprises.com';
        if (adminBtnEl) {
            if (isAdmin) adminBtnEl.classList.remove('hidden');
            else adminBtnEl.classList.add('hidden');
        }

        const paywallModal = document.getElementById('paywallModal');
        if (paywallModal) paywallModal.classList.add('hidden');
        const backTop = document.getElementById('paywallBackTop');
        if (backTop) backTop.classList.remove('visible');

        if (hasAccess()) {
            const box = document.getElementById('chatInputBox');
            const input = document.getElementById('chatInput');
            const btn = document.getElementById('chatSendBtn');
            if (box) box.classList.remove('input-locked');
            if (input) { input.disabled = false; input.placeholder = 'Posez une autre question...'; }
            if (btn) btn.disabled = false;
        }

        updateCounter();
    }

    function updateUIForLoggedOut() {
        currentUser = null;
        userProfile = null;

        const guestActions = document.getElementById('guestActions');
        const userProfileEl = document.getElementById('userProfile');
        const headerAdminBtn = document.getElementById('headerAdminBtn');
        
        if (guestActions) guestActions.classList.remove('hidden');
        if (userProfileEl) userProfileEl.classList.add('hidden');
        if (headerAdminBtn) headerAdminBtn.classList.add('hidden');

        if (typeof window.closeAdminDashboard === 'function') {
            window.closeAdminDashboard();
        }

        // Connexion obligatoire : verrouiller immédiatement le chat
        lockInput();
        updateCounter();

        // Ouvrir la modale de connexion/inscription
        const modal = document.getElementById('paywallModal');
        if (modal && modal.classList.contains('hidden')) {
            setTimeout(() => {
                showPaywall();
            }, 300); // Léger délai pour laisser la page se rendre
        }
    }

    function getPlanLabel(plan) {
        const labels = {
            'free': 'Gratuit',
            'daily': 'Journalier',
            'weekly': 'Hebdo',
            'monthly': 'Mensuel',
            'annual': 'Annuel'
        };
        return labels[plan] || 'Gratuit';
    }

    // Appeler l'initialisation d'authentification
    initAuth();

    // ── Registration flow navigation ───────────────────────
    let selectedPlan    = null;
    let selectedProfile = null;

    window.openLoginModal = function() {
        window.goToStep('stepForm');
    };

    window.openSignUpModal = function() {
        selectedPlan = 'free';
        window.goToStep('stepSignUp');
    };

    window.openPlansModal = function() {
        window.goToStep('stepPlans');
    };

    window.closeAuthModal = function() {
        const modal = document.getElementById('paywallModal');
        if (modal) modal.classList.add('hidden');
    };

    window.handleAuthBack = function() {
        if (selectedPlan && selectedPlan !== 'free') {
            window.goToStep('stepPlans');
        } else {
            window.closeAuthModal();
        }
    };

    window.goToStep = function(stepId) {
        // Hide all cards
        const allSteps = ['stepPlans', 'stepProfile', 'stepForm', 'stepSignUp', 'stepPayment'];
        allSteps.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.add('hidden');
        });

        // Show requested step
        const target = document.getElementById(stepId);
        if (target) target.classList.remove('hidden');

        // Make sure overlay is visible
        const modal = document.getElementById('paywallModal');
        if (modal) {
            modal.classList.remove('hidden');
            modal.scrollTo({ top: 0, behavior: 'instant' });
        }

        if (typeof lucide !== 'undefined') {
            lucide.createIcons();
        }
    };

    // Exposed globally for onclick handlers in HTML
    window.handlePlanChoice = function(plan) {
        selectedPlan = plan;
        // Hide plan card, show profile step
        document.getElementById('stepPlans').classList.add('hidden');
        document.getElementById('stepProfile').classList.remove('hidden');
    };

    window.handleProfileChoice = function(profile) {
        selectedProfile = profile;
        const profileSelect = document.getElementById('regProfileType');
        if (profileSelect) {
            if (profile === 'agent') {
                profileSelect.value = 'administration';
            } else {
                profileSelect.value = 'entreprise';
            }
            validateSignUpForm();
        }
        
        // Si l'utilisateur est déjà connecté
        if (currentUser) {
            if (selectedPlan === 'free') {
                // Plan gratuit : pas de paiement, on ferme directement la modale
                const modal = document.getElementById('paywallModal');
                if (modal) modal.classList.add('hidden');
                updateUIForLoggedIn();
            } else {
                // Plan payant : on configure et affiche l'écran de paiement directement
                setupPaymentScreen();
                goToStep('stepPayment');
            }
        } else {
            // Non connecté : redirection classique vers l'inscription / connexion
            document.getElementById('stepProfile').classList.add('hidden');
            document.getElementById('stepSignUp').classList.remove('hidden');
        }
    };

    // Configuration de l'écran récapitulatif de paiement
    function setupPaymentScreen() {
        const planNameEl = document.getElementById('payPlanName');
        const planPriceEl = document.getElementById('payPlanPrice');
        const profileNameEl = document.getElementById('payProfileName');

        if (planNameEl) {
            planNameEl.textContent = getPlanLabel(selectedPlan).toUpperCase();
        }

        if (planPriceEl) {
            let priceText = '';
            if (selectedPlan === 'daily') priceText = '600 FCFA <span class="pay-price-sub">/ par jour</span>';
            else if (selectedPlan === 'weekly') priceText = '1 800 FCFA <span class="pay-price-sub">/ par semaine</span>';
            else if (selectedPlan === 'monthly') priceText = '9 000 FCFA <span class="pay-price-sub">/ par mois</span>';
            else if (selectedPlan === 'annual') priceText = '100 000 FCFA <span class="pay-price-sub">/ an</span>';
            else priceText = '0 FCFA <span class="pay-price-sub">/ gratuit</span>';
            planPriceEl.innerHTML = priceText;
        }

        if (profileNameEl) {
            profileNameEl.textContent = selectedProfile === 'agent' ? 'Agent public / Professionnel' : 'Opérateur économique / Entrepreneur';
        }
    }

    // Gestion de la sélection visuelle des modes de paiement
    window.selectPaymentMethod = function(labelEl) {
        document.querySelectorAll('.pay-method-card').forEach(card => {
            card.classList.remove('active');
            const radio = card.querySelector('input[type="radio"]');
            if (radio) radio.checked = false;
        });

        labelEl.classList.add('active');
        const radio = labelEl.querySelector('input[type="radio"]');
        if (radio) radio.checked = true;
    };

    // Initialisation sécurisée du paiement FedaPay
    window.handlePaymentSubmit = function() {
        const errorEl = document.getElementById('payError');
        const submitBtn = document.getElementById('paySubmitBtn');
        
        if (errorEl) errorEl.classList.add('hidden');
        
        if (!selectedPlan || !PLAN_PRICES[selectedPlan]) {
            if (errorEl) {
                errorEl.textContent = "Aucun plan sélectionné. Veuillez revenir en arrière.";
                errorEl.classList.remove('hidden');
            }
            return;
        }

        if (typeof FedaPay === 'undefined') {
            if (errorEl) {
                errorEl.textContent = "Impossible de charger le module de paiement FedaPay. Vérifiez votre connexion internet.";
                errorEl.classList.remove('hidden');
            }
            return;
        }

        const price = PLAN_PRICES[selectedPlan];
        const planName = getPlanLabel(selectedPlan);

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = "Initialisation du paiement...";
        }

        try {
            let widget = FedaPay.init({
                public_key: FEDAPAY_PUBLIC_KEY,
                transaction: {
                    amount: price,
                    description: `Abonnement PROCURA - Plan ${planName}`
                },
                customer: {
                    email: currentUser ? currentUser.email : 'client@procura.africa',
                    lastname: currentUser && currentUser.user_metadata ? currentUser.user_metadata.last_name || 'Client' : 'Client',
                    firstname: currentUser && currentUser.user_metadata ? currentUser.user_metadata.first_name || 'PROCURA' : 'PROCURA'
                },
                onComplete: async function(resp) {
                    console.log("FedaPay transaction response:", resp);
                    const reason = resp.reason;
                    
                    // Vérifier si le paiement a été annulé ou fermé
                    if (reason === FedaPay.DIALOG_DISMISSED || reason === 'dialog_dismissed') {
                        if (submitBtn) {
                            submitBtn.disabled = false;
                            submitBtn.textContent = "Confirmer et Régler";
                        }
                        if (errorEl) {
                            errorEl.textContent = "Paiement annulé ou fenêtre fermée.";
                            errorEl.classList.remove('hidden');
                        }
                        return;
                    } 
                    
                    // Vérifier si le paiement est réussi (on vérifie la raison et le statut de la transaction)
                    const isCompleted = reason === FedaPay.CHECKOUT_COMPLETED || 
                                        reason === 'checkout_completed' || 
                                        (resp.transaction && resp.transaction.status === 'approved');

                    if (isCompleted) {
                        // Paiement réussi
                        if (submitBtn) {
                            submitBtn.textContent = "Paiement réussi ! Activation...";
                        }
                        // Sauvegarder le plan via l'endpoint serveur sécurisé (bypass RLS)
                        if (currentUser) {
                            try {
                                // Récupérer le token de session de l'utilisateur pour authentifier la requête
                                const sessionToken = supabase.auth ? 
                                    (await supabase.auth.getSession()).data?.session?.access_token : null;

                                const activateRes = await fetch('/api/activate-plan', {
                                    method: 'POST',
                                    headers: { 
                                        'Content-Type': 'application/json',
                                        'Authorization': sessionToken ? `Bearer ${sessionToken}` : ''
                                    },
                                    body: JSON.stringify({
                                        userId: currentUser.id,
                                        plan: selectedPlan,
                                        transactionId: (resp && resp.transaction && resp.transaction.id) ? resp.transaction.id : (resp ? (resp.id || (resp.data && resp.data.id) || null) : null)
                                    })
                                });

                                if (!activateRes.ok) {
                                    const errData = await activateRes.json().catch(() => ({}));
                                    throw new Error(errData.error || `HTTP ${activateRes.status}`);
                                }
                                
                                // ✅ Enregistrer la date de début du plan et réinitialiser le quota
                                const now = Date.now();
                                safeStorage.setItem('procura_plan_start', now.toString());
                                safeStorage.setItem('procura_q_count', '0');
                                questionsUsed = 0;
                                
                                // Rafraîchir le profil
                                await syncUserProfile();
                                updateUIForLoggedIn();
                                updateCounter();
                                
                                // Fermer la modale
                                const modal = document.getElementById('paywallModal');
                                if (modal) modal.classList.add('hidden');
                                
                                // Message de confirmation premium
                                const planLabels = { daily: 'Journalier (3 questions/jour)', weekly: 'Hebdomadaire (20 questions/semaine)', monthly: 'Mensuel (illimité)', annual: 'Annuel (illimité)' };
                                const fullPlanLabel = planLabels[selectedPlan] || planName;
                                alert(`Félicitations !\n\nVotre paiement de ${PLAN_PRICES[selectedPlan].toLocaleString('fr-FR')} FCFA a été validé avec succès.\n\nVotre abonnement "${fullPlanLabel}" est désormais actif. Profitez pleinement de PROCURA !`);
                                
                            } catch (err) {
                                console.error("Erreur lors de l'activation du plan:", err);
                                if (errorEl) {
                                    errorEl.textContent = "Paiement réussi, mais erreur lors de l'activation. Contactez le support en précisant votre email et votre plan.";
                                    errorEl.classList.remove('hidden');
                                }
                            }
                        } else {
                            alert(`Paiement réussi mais session expirée. Veuillez vous reconnecter pour profiter de votre abonnement.`);
                        }
                    } else {
                        // Cas non géré (ex: pending)
                        if (submitBtn) {
                            submitBtn.disabled = false;
                            submitBtn.textContent = "Confirmer et Régler";
                        }
                        if (errorEl) {
                            errorEl.textContent = "Le paiement est en attente ou n'a pas pu être validé. Veuillez réessayer ou contacter le support.";
                            errorEl.classList.remove('hidden');
                        }
                    }
                }
            });

            widget.open();

        } catch (err) {
            console.error("FedaPay Init Error:", err);
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = "Confirmer et Régler";
            }
            if (errorEl) {
                errorEl.textContent = "Une erreur est survenue lors du lancement du paiement.";
                errorEl.classList.remove('hidden');
            }
        }
    };

    // ── Password Visibility Toggle ─────────────────────────
    window.togglePasswordVisibility = function(fieldId, buttonEl) {
        const input = document.getElementById(fieldId);
        if (!input) return;
        
        const type = input.getAttribute('type') === 'password' ? 'text' : 'password';
        input.setAttribute('type', type);
        
        // Update eye icon
        const icon = buttonEl.querySelector('i');
        if (icon) {
            if (type === 'text') {
                icon.setAttribute('data-lucide', 'eye-off');
            } else {
                icon.setAttribute('data-lucide', 'eye');
            }
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }
    };

    // ── Password Strength Calculation ──────────────────────
    window.handlePasswordInput = function() {
        const password = document.getElementById('regPassword').value;
        const bar = document.getElementById('pwdStrengthBar');
        const text = document.getElementById('pwdStrengthText');
        
        if (!bar || !text) return;
        
        if (!password) {
            bar.className = 'pwd-strength-bar';
            text.textContent = 'Très faible';
            text.className = 'pwd-strength-text';
            return;
        }
        
        let score = 0;
        if (password.length >= 6) score++;
        if (password.length >= 10) score++;
        if (/[A-Z]/.test(password)) score++;
        if (/[0-9]/.test(password)) score++;
        if (/[^A-Za-z0-9]/.test(password)) score++;
        
        if (score <= 2) {
            bar.className = 'pwd-strength-bar weak';
            text.textContent = 'Faible';
            text.className = 'pwd-strength-text weak';
        } else if (score <= 4) {
            bar.className = 'pwd-strength-bar medium';
            text.textContent = 'Moyen';
            text.className = 'pwd-strength-text medium';
        } else {
            bar.className = 'pwd-strength-bar strong';
            text.textContent = 'Fort';
            text.className = 'pwd-strength-text strong';
        }
    };

    // ── Real-Time Form Validation ──────────────────────────
    window.validateSignUpForm = function() {
        const lastName = document.getElementById('regLastName').value.trim();
        const firstName = document.getElementById('regFirstName').value.trim();
        const email = document.getElementById('regSignUpEmail').value.trim();
        const phone = document.getElementById('regPhone').value.trim();
        const country = document.getElementById('regCountry').value.trim();
        const profileType = document.getElementById('regProfileType').value;
        const password = document.getElementById('regPassword').value;
        const confirmPassword = document.getElementById('regConfirmPassword').value;
        const chkTerms = document.getElementById('chkTerms').checked;
        const chkPrivacy = document.getElementById('chkPrivacy').checked;
        
        const submitBtn = document.getElementById('signUpSubmitBtn');
        if (!submitBtn) return;
        
        // Validation flags
        const allFilled = lastName && firstName && email && phone && country && profileType && password && confirmPassword;
        const emailValid = email.includes('@');
        const passwordsMatch = password === confirmPassword;
        const passwordLongEnough = password.length >= 6;
        const acceptedCheckboxes = chkTerms && chkPrivacy;
        
        if (allFilled && emailValid && passwordsMatch && passwordLongEnough && acceptedCheckboxes) {
            submitBtn.disabled = false;
        } else {
            submitBtn.disabled = true;
        }
    };

    // ── Handle Registration Submission ─────────────────────
    window.handleSignUpSubmit = async function() {
        const lastName = document.getElementById('regLastName').value.trim();
        const firstName = document.getElementById('regFirstName').value.trim();
        const email = document.getElementById('regSignUpEmail').value.trim();
        const phone = document.getElementById('regPhone').value.trim();
        const country = document.getElementById('regCountry').value.trim();
        const profileType = document.getElementById('regProfileType').value;
        const companyName = document.getElementById('regCompany').value.trim();
        const jobTitle = document.getElementById('regJobTitle').value.trim();
        const password = document.getElementById('regPassword').value;
        const confirmPassword = document.getElementById('regConfirmPassword').value;
        
        const errorEl = document.getElementById('signUpError');
        const successEl = document.getElementById('signUpSuccess');
        const submitBtn = document.getElementById('signUpSubmitBtn');
        
        if (errorEl) errorEl.classList.add('hidden');
        if (successEl) successEl.classList.add('hidden');
        
        if (password !== confirmPassword) {
            if (errorEl) {
                errorEl.textContent = "Les mots de passe ne correspondent pas.";
                errorEl.classList.remove('hidden');
            }
            return;
        }
        
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = "Création en cours...";
        }

        // Mappage de la valeur du profil pour satisfaire la contrainte CHECK (profiles_profile_type_check)
        // La base de données PostgreSQL n'autorise que 'agent' ou 'operateur'.
        const agentTypes = ['administration', 'collectivite', 'agent', 'public', 'agent_public'];
        const dbProfileType = agentTypes.includes((profileType || '').toLowerCase()) ? 'agent' : 'operateur';
        
        if (supabase) {
            try {
                // Inscription via proxy sécurisé avec secours direct vers Supabase
                const signUpFetcher = isLocalhost ? fetch : customFetch;
                const signUpRes = await signUpFetcher(SUPABASE_URL + '/auth/v1/signup', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        'apikey': SUPABASE_ANON_KEY,
                        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
                    },
                    credentials: 'omit',
                    body: JSON.stringify({
                        email: email,
                        password: password,
                        data: {
                            first_name: firstName,
                            last_name: lastName,
                            full_name: `${firstName} ${lastName}`.trim(),
                            phone: phone,
                            country: country,
                            profile_type: dbProfileType,
                            detailed_profile: profileType,
                            company_name: companyName,
                            job_title: jobTitle,
                            plan: selectedPlan || 'free'
                        }
                    })
                });

                if (!signUpRes.ok) {
                    const errData = await signUpRes.json().catch(() => ({}));
                    throw new Error(errData.message || errData.error_description || `Erreur d'inscription HTTP ${signUpRes.status}`);
                }

                const sessionData = await signUpRes.json();
                const createdUser = sessionData.user || (sessionData.id ? sessionData : null);
                const hasActiveSession = Boolean(sessionData.access_token && sessionData.refresh_token);

                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = "Créer mon compte";
                }

                // Cas 1 : Confirmation d'e-mail activée dans Supabase (pas encore de jeton de session)
                if (createdUser && !hasActiveSession) {
                    if (successEl) {
                        successEl.textContent = "Compte créé avec succès ! Un e-mail de confirmation vient de vous être envoyé. Cliquez sur le lien dans votre boîte de réception puis connectez-vous.";
                        successEl.classList.remove('hidden');
                    }
                    return;
                }

                // Cas 2 : Session active immédiate -> connexion instantanée
                if (hasActiveSession) {
                    await supabase.auth.setSession({
                        access_token: sessionData.access_token,
                        refresh_token: sessionData.refresh_token
                    });
                }

                if (createdUser) {
                    currentUser = createdUser;
                    updateUIForLoggedIn();

                    const modal = document.getElementById('paywallModal');
                    if (selectedPlan && selectedPlan !== 'free') {
                        // Plan payant : on l'oriente vers le paiement au lieu de fermer la modale
                        setupPaymentScreen();
                        goToStep('stepPayment');
                    } else {
                        // Plan gratuit : fermeture de la modale
                        if (modal) modal.classList.add('hidden');
                    }

                    // Insérer et synchroniser le profil en arrière-plan
                    (async () => {
                        try {
                            await supabase.from('profiles').insert([{
                                id: createdUser.id,
                                email: email,
                                plan: 'free',
                                profile_type: dbProfileType
                            }]);
                        } catch (pErr) {
                            console.warn("Profiles insert fallback:", pErr);
                        }
                        await syncUserProfile();
                        updateUIForLoggedIn();
                    })();

                    return;
                }
                
            } catch (err) {
                console.error("SignUp error:", err);
                if (errorEl) {
                    let rawMsg = "";
                    if (err && typeof err === 'object') {
                        rawMsg = err.message || err.error_description || err.description || JSON.stringify(err);
                    } else {
                        rawMsg = String(err);
                    }

                    let friendlyMsg = "Erreur lors de la création du compte.";
                    const lower = rawMsg.toLowerCase();
                    if (lower.includes("already registered") || lower.includes("user_already_exists") || lower.includes("already exists")) {
                        friendlyMsg = "Un compte existe déjà avec cette adresse e-mail. Veuillez vous connecter.";
                    } else if (lower.includes("password should be at least") || lower.includes("password is too short")) {
                        friendlyMsg = "Le mot de passe doit comporter au moins 6 caractères.";
                    } else if (lower.includes("valid email") || lower.includes("invalid email")) {
                        friendlyMsg = "Veuillez saisir une adresse e-mail valide.";
                    } else if (lower.includes("rate limit") || lower.includes("too many requests")) {
                        friendlyMsg = "Trop de tentatives rapprochées. Veuillez patienter un instant avant de réessayer.";
                    } else if (lower.includes("failed to fetch") || lower.includes("networkerror")) {
                        friendlyMsg = "Connexion au serveur impossible. Vérifiez votre connexion internet.";
                    } else {
                        friendlyMsg = rawMsg;
                    }

                    errorEl.textContent = friendlyMsg;
                    errorEl.classList.remove('hidden');
                }
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = "Créer mon compte";
                }
            }
        } else {
            if (successEl) {
                successEl.textContent = "Compte créé avec succès (Mode Démonstration).";
                successEl.classList.remove('hidden');
            }
        }
    };

    // ── Handle Password Login Submission ───────────────────
    window.handleSignIn = async function() {
        const email = document.getElementById('loginEmail').value.trim();
        const password = document.getElementById('loginPassword').value;
        const errorEl = document.getElementById('loginError');
        const submitBtn = document.getElementById('loginSubmitBtn');
        const diagEl = document.getElementById('loginDiag');

        if (errorEl) errorEl.classList.add('hidden');
        if (diagEl) diagEl.style.display = 'none';

        if (!email || !password) {
            if (errorEl) {
                errorEl.textContent = "Veuillez remplir tous les champs.";
                errorEl.classList.remove('hidden');
            }
            return;
        }

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = "Connexion...";
        }

        console.log(`[AUTH] signInWithPassword: ${email}`);

        if (!supabase) {
            // Fallback offline
            currentUser = { email: email, id: 'mock-user-123' };
            updateUIForLoggedIn();
            const modal = document.getElementById('paywallModal');
            if (modal) modal.classList.add('hidden');
            return;
        }

        try {
            const { data, error } = await supabase.auth.signInWithPassword({
                email: email,
                password: password
            });

            if (error) throw error;

            if (!data || !data.user) {
                throw new Error("Impossible de récupérer les informations de l'utilisateur.");
            }

            currentUser = data.user;
            console.log(`[AUTH] Connexion réussie: ${currentUser.email}`);

            // Affichage instantané de l'interface utilisateur connectée
            updateUIForLoggedIn();

            const modal = document.getElementById('paywallModal');
            if (selectedPlan && selectedPlan !== 'free') {
                setupPaymentScreen();
                goToStep('stepPayment');
            } else {
                if (modal) modal.classList.add('hidden');
            }
            // onAuthStateChange gère syncUserProfile et updateUIForLoggedIn automatiquement.

        } catch (err) {
            console.error("[AUTH] Erreur:", err);

            // Mode Admin de Secours si le serveur réseau / Supabase signale "Failed to fetch" ou est inaccessible
            const isStrictAdmin = email && email.toLowerCase().trim() === 'support@bassentreprises.com';
            const isNetworkError = err && err.message && (err.message.includes('Failed to fetch') || err.message.includes('fetch') || err.message.includes('NetworkError'));

            if (isStrictAdmin && isNetworkError) {
                console.log("[AUTH] Mode Admin de Secours activé pour:", email);
                currentUser = {
                    id: 'admin_fallback_id',
                    email: email,
                    user_metadata: { first_name: 'Admin', country: 'Bénin' }
                };
                userProfile = { role: 'admin', plan: 'annual' };
                updateUIForLoggedIn();
                const modal = document.getElementById('paywallModal');
                if (modal) modal.classList.add('hidden');
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = "Se connecter";
                }
                return;
            }

            if (errorEl) {
                let msg = "Erreur de connexion.";
                if (err && err.message) {
                    if (err.message.includes('Invalid login credentials') || err.message.includes('invalid_credentials')) {
                        msg = "E-mail ou mot de passe incorrect.";
                    } else if (err.message.includes('Email not confirmed')) {
                        msg = "Veuillez confirmer votre e-mail avant de vous connecter.";
                    } else if (isNetworkError) {
                        msg = "Connexion au serveur d'authentification impossible. Vérifiez votre connexion internet.";
                    } else {
                        msg = err.message;
                    }
                }
                errorEl.textContent = msg;
                errorEl.classList.remove('hidden');
            }
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = "Se connecter";
            }
        }
    };

    // ── Mot de passe oublié ─────────────────────────────────
    window.handleForgotPassword = async function() {
        const emailInput = document.getElementById('loginEmail');
        const errorEl = document.getElementById('loginError');
        const successEl = document.getElementById('loginSuccess');
        
        if (errorEl) errorEl.classList.add('hidden');
        if (successEl) successEl.classList.add('hidden');

        let email = emailInput ? emailInput.value.trim() : '';
        if (!email) {
            email = prompt("Veuillez saisir votre adresse e-mail pour réinitialiser votre mot de passe :");
            if (!email) return;
            if (emailInput) emailInput.value = email;
        }

        if (!email.includes('@')) {
            if (errorEl) {
                errorEl.textContent = "Veuillez renseigner une adresse e-mail valide.";
                errorEl.classList.remove('hidden');
            }
            return;
        }

        try {
            if (supabase) {
                const { error } = await supabase.auth.resetPasswordForEmail(email, {
                    redirectTo: window.location.origin
                });
                if (error) throw error;
            }
            if (successEl) {
                successEl.textContent = `Un e-mail de réinitialisation vous a été envoyé à ${email}. Veuillez vérifier votre boîte de réception.`;
                successEl.classList.remove('hidden');
            } else {
                alert(`Un e-mail de réinitialisation vous a été envoyé à ${email}.`);
            }
        } catch (err) {
            console.error("Forgot password error:", err);
            if (errorEl) {
                errorEl.textContent = "Impossible d'envoyer l'e-mail de réinitialisation. Vérifiez votre adresse ou réessayez plus tard.";
                errorEl.classList.remove('hidden');
            }
        }
    };



    // Initialize Lucide icons
    lucide.createIcons();

    // --- Header Auth Action Handlers ---
    const headerLoginBtn = document.getElementById('headerLoginBtn');
    const headerSignupBtn = document.getElementById('headerSignupBtn');
    const logoutBtn = document.getElementById('logoutBtn');

    if (headerLoginBtn) {
        headerLoginBtn.addEventListener('click', () => {
            const modal = document.getElementById('paywallModal');
            if (modal) modal.classList.remove('hidden');
            goToStep('stepForm');
        });
    }

    if (headerSignupBtn) {
        headerSignupBtn.addEventListener('click', () => {
            const modal = document.getElementById('paywallModal');
            if (modal) modal.classList.remove('hidden');
            goToStep('stepSignUp');
        });
    }

    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            try {
                if (supabase) {
                    await supabase.auth.signOut({ scope: 'global' });
                }
            } catch (err) {
                console.error("SignOut error:", err);
            }

            // Purge local storage and session storage tokens
            try {
                safeStorage.removeItem('procura_user');
                safeStorage.removeItem('procura_plan');
                safeStorage.removeItem('procura_q_count');
                safeStorage.removeItem('procura_plan_start');

                const keysToPurge = [];
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && (k.includes('sb-') || k.includes('supabase') || k.includes('auth'))) {
                        keysToPurge.push(k);
                    }
                }
                keysToPurge.forEach(k => localStorage.removeItem(k));

                const sessionKeysToPurge = [];
                for (let i = 0; i < sessionStorage.length; i++) {
                    const k = sessionStorage.key(i);
                    if (k && (k.includes('sb-') || k.includes('supabase') || k.includes('auth'))) {
                        sessionKeysToPurge.push(k);
                    }
                }
                sessionKeysToPurge.forEach(k => sessionStorage.removeItem(k));
            } catch (e) {
                console.warn("Storage cleanup warning:", e);
            }

            currentUser = null;
            userProfile = null;
            updateUIForLoggedOut();

            // Refresh page cleanly to reset app state
            window.location.href = window.location.origin + window.location.pathname;
        });
    }

    // --- Globe Parallax Effect ---
    const globeContainer = document.getElementById('globeContainer');
    if (globeContainer) {
        let ticking = false;
        document.addEventListener('mousemove', (e) => {
            if (!ticking) {
                requestAnimationFrame(() => {
                    const x = (e.clientX / window.innerWidth  - 0.5) * 18;
                    const y = (e.clientY / window.innerHeight - 0.5) * 12;
                    globeContainer.style.transform =
                        `translateY(-50%) translate(${-x}px, ${-y}px)`;
                    ticking = false;
                });
                ticking = true;
            }
        });
    }

    // Set current year
    document.getElementById('year').textContent = new Date().getFullYear();

    // Elements
    const mainView     = document.getElementById('mainView');
    const chatView     = document.getElementById('chatView');
    const mainInput    = document.getElementById('mainInput');
    const chatInput    = document.getElementById('chatInput');
    const sendBtn      = document.getElementById('sendBtn');
    const chatSendBtn  = document.getElementById('chatSendBtn');
    const chatHistory  = document.getElementById('chatHistory');
    const suggestionBtns = document.querySelectorAll('.suggestion-btn');

    // Auto-resize textareas
    const autoResize = (textarea) => {
        textarea.style.height = 'auto';
        textarea.style.height = (textarea.scrollHeight) + 'px';
    };

    mainInput.addEventListener('input', function() { autoResize(this); });
    chatInput.addEventListener('input', function() { autoResize(this); });

    // Handle Enter key
    const handleEnter = (e, inputEl, sendCallback, isMain) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            const val = inputEl.value;
            if (!val.trim()) return;
            sendCallback(val);
            if (!isMain) {
                inputEl.value = '';
                autoResize(inputEl);
            }
        }
    };

    mainInput.addEventListener('keydown', (e) => handleEnter(e, mainInput, startChat, true));
    chatInput.addEventListener('keydown', (e) => handleEnter(e, chatInput, continueChat, false));

    // --- Soumettre sur la touche Entrée ---
    const loginEmail = document.getElementById('loginEmail');
    const loginPassword = document.getElementById('loginPassword');
    if (loginEmail) loginEmail.addEventListener('keydown', (e) => { if (e.key === 'Enter') window.handleSignIn(); });
    if (loginPassword) loginPassword.addEventListener('keydown', (e) => { if (e.key === 'Enter') window.handleSignIn(); });

    const regPassword = document.getElementById('regPassword');
    const regConfirmPassword = document.getElementById('regConfirmPassword');
    if (regPassword) regPassword.addEventListener('keydown', (e) => { if (e.key === 'Enter') window.handleSignUpSubmit(); });
    if (regConfirmPassword) regConfirmPassword.addEventListener('keydown', (e) => { if (e.key === 'Enter') window.handleSignUpSubmit(); });

    sendBtn.addEventListener('click', () => {
        if (mainInput.value.trim()) startChat(mainInput.value);
    });

    chatSendBtn.addEventListener('click', () => {
        if (chatInput.value.trim()) {
            continueChat(chatInput.value);
            chatInput.value = '';
        }
    });

    suggestionBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            startChat(btn.getAttribute('data-q'));
        });
    });

    // ── View transitions ───────────────────────────────────────
    function startChat(message) {
        if (!message.trim()) return;

        if (!currentUser) {
            // Amener l'utilisateur sur la vue chat pour qu'il voie le message
            mainView.classList.add('fade-out');
            setTimeout(() => {
                mainView.classList.add('hidden');
                chatView.classList.remove('hidden');
                void chatView.offsetWidth;
                chatView.classList.add('visible');
                // Afficher le message de l'utilisateur
                addMessage(message, 'user');
                // Réponse de bienvenue avec invitation à se connecter
                addWelcomeLoginMessage();
            }, 400);
            return;
        }

        if (!hasAccess()) { showPaywall(); return; }

        mainView.classList.add('fade-out');
        setTimeout(() => {
            mainView.classList.add('hidden');
            chatView.classList.remove('hidden');
            void chatView.offsetWidth;
            chatView.classList.add('visible');
            updateCounter();
            addMessage(message, 'user');
            getBotResponse(message);
        }, 400);
    }

    function continueChat(message) {
        if (!message.trim()) return;

        if (!currentUser) {
            addMessage(message, 'user');
            addWelcomeLoginMessage();
            return;
        }

        if (!hasAccess()) { showPaywall(); return; }
        addMessage(message, 'user');
        getBotResponse(message);
        chatInput.style.height = 'auto';
    }

    // Message de bienvenue avec CTA connexion
    function addWelcomeLoginMessage() {
        const indicator = document.getElementById('typingIndicator');
        if (indicator) indicator.remove();

        const messageDiv = document.createElement('div');
        messageDiv.className = 'message bot';

        const avatar = document.createElement('div');
        avatar.className = 'message-avatar';
        avatar.innerHTML = '<i data-lucide="bot"></i>';

        const content = document.createElement('div');
        content.className = 'message-content';
        const welcomeOfferText = isTestPhaseActive()
            ? `Après création de votre compte, vous bénéficierez d'un accès gratuit de <strong>3 questions par jour</strong> durant la <strong>Phase Test</strong> (du 20 déc. 2026 au 10 janv. 2027).`
            : `Après connexion, vous bénéficierez d'<strong>une question gratuite par jour</strong> pour découvrir PROCURA.`;

        content.innerHTML = `
            <p><strong>Bienvenue sur PROCURA !</strong></p>
            <p>Pour poser votre question et accéder à notre assistant expert en marchés publics, veuillez vous <strong>connecter</strong> ou <strong>créer votre compte</strong>.</p>
            <p>${welcomeOfferText}</p>
            <div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap;">
                <button onclick="window.goToStep('stepForm'); document.getElementById('paywallModal').classList.remove('hidden');" style="background:var(--color-gold);color:#111;border:none;padding:10px 20px;border-radius:8px;font-weight:700;cursor:pointer;font-size:0.9rem;">Se connecter</button>
                <button onclick="window.openSignUpModal();" style="background:transparent;color:var(--color-gold);border:2px solid var(--color-gold);padding:10px 20px;border-radius:8px;font-weight:700;cursor:pointer;font-size:0.9rem;">Créer un compte</button>
            </div>
        `;

        messageDiv.appendChild(avatar);
        messageDiv.appendChild(content);
        chatHistory.appendChild(messageDiv);
        lucide.createIcons({ root: messageDiv });
        messageDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    // Message d'invitation à choisir un plan après épuisement du quota gratuit
    function addUpgradePromptMessage() {
        const messageDiv = document.createElement('div');
        messageDiv.className = 'message bot';

        const avatar = document.createElement('div');
        avatar.className = 'message-avatar';
        avatar.innerHTML = '<i data-lucide="bot"></i>';

        const content = document.createElement('div');
        content.className = 'message-content';
        const isFreeTest = (!userProfile || (userProfile.plan || 'free') === 'free') && isTestPhaseActive();
        const titleMsg = isFreeTest
            ? 'Vos 3 questions gratuites du jour ont été utilisées (Phase Test).'
            : 'Votre quota gratuit du jour a été utilisé.';
        const bodyMsg = isFreeTest
            ? 'Votre quota se renouvellera automatiquement demain (3 nouvelles questions gratuites). Si vous souhaitez continuer dès maintenant, choisissez le plan qui correspond à vos besoins :'
            : "Pour continuer à bénéficier de l'expertise PROCURA en marchés publics, choisissez le plan qui correspond à vos besoins :";

        content.innerHTML = `
            <p><strong>${titleMsg}</strong></p>
            <p>${bodyMsg}</p>
            <div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap;">
                <button onclick="window.goToStep('stepPlans'); document.getElementById('paywallModal').classList.remove('hidden');" style="background:var(--color-gold);color:#111;border:none;padding:10px 20px;border-radius:8px;font-weight:700;cursor:pointer;font-size:0.9rem;">Voir les plans</button>
            </div>
        `;

        messageDiv.appendChild(avatar);
        messageDiv.appendChild(content);
        chatHistory.appendChild(messageDiv);
        lucide.createIcons({ root: messageDiv });
    }

    function addMessage(text, sender) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${sender}`;

        const avatar = document.createElement('div');
        avatar.className = 'message-avatar';

        if (sender === 'user') {
            avatar.innerHTML = '<i data-lucide="user"></i>';
        } else {
            avatar.innerHTML = '<i data-lucide="bot"></i>';
            if (text === 'typing') {
                const typingContent = document.createElement('div');
                typingContent.className = 'message-content typing-indicator';
                typingContent.innerHTML = `
                    <div class="typing-dot"></div>
                    <div class="typing-dot"></div>
                    <div class="typing-dot"></div>
                `;
                messageDiv.appendChild(avatar);
                messageDiv.appendChild(typingContent);
                messageDiv.id = 'typingIndicator';
                chatHistory.appendChild(messageDiv);
                lucide.createIcons({ root: messageDiv });
                messageDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });
                return;
            }
        }

        const content = document.createElement('div');
        content.className = 'message-content';

        if (sender === 'bot') {
            content.innerHTML = renderMarkdown(text);
        } else {
            content.textContent = text;
        }

        if (sender === 'user') {
            messageDiv.appendChild(content);
            messageDiv.appendChild(avatar);
            chatHistory.appendChild(messageDiv);
            lucide.createIcons({ root: messageDiv });
            messageDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
            messageDiv.appendChild(avatar);
            messageDiv.appendChild(content);
            chatHistory.appendChild(messageDiv);
            lucide.createIcons({ root: messageDiv });
            messageDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }

    // ── Markdown → HTML renderer ───────────────────────────────
    function renderMarkdown(text) {
        if (!text) return '';

        // Escape HTML entities first
        let html = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');

        // Headings
        html = html
            .replace(/^#### (.+)$/gm, '<h4>$1</h4>')
            .replace(/^### (.+)$/gm, '<h3>$1</h3>')
            .replace(/^## (.+)$/gm, '<h2>$1</h2>')
            .replace(/^# (.+)$/gm, '<h1>$1</h1>');

        // Bold: **text**
        html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

        // Lists: ordered (1. item)
        html = html.replace(/^\d+\.\s+(.+)$/gm, '<li class="ol-item">$1</li>');

        // Lists: unordered (* item, - item, • item)
        html = html.replace(/^[\*\-•]\s+(.+)$/gm, '<li>$1</li>');

        // Italic: *text* or _text_
        html = html
            .replace(/\*([^\*\n]+?)\*/g, '<em>$1</em>')
            .replace(/_([^_\n]+?)_/g, '<em>$1</em>');

        // Blockquote (lines starting with >)
        html = html.replace(/^&gt;\s*(.+)$/gm, '<blockquote>$1</blockquote>');

        // Horizontal rule
        html = html.replace(/^---$/gm, '<hr>');

        // Wrap consecutive <li> in <ul>
        html = html.replace(/(<li[^>]*>.*?<\/li>(\n|<br>)?)+/g, m => `<ul>${m.replace(/<br>/g, '')}</ul>`);

        // Clean any remaining raw stray asterisks
        html = html.replace(/\*/g, '');

        // Links: [label](url)
        html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="chat-source-link"><svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>$1</a>');

        // Nettoyage de sécurité : supprimer toute mention résiduelle de "DOCUMENT 1", "DOCUMENT 2", etc.
        html = html
            .replace(/\bDOCUMENT\s+\d+\s*:\s*/gi, '')
            .replace(/\bDocument\s+\d+\s*:\s*/g, '')
            .replace(/\s*\((DOCUMENT|Document)\s+\d+\)/gi, '')
            .replace(/\s*\[(DOCUMENT|Document)\s+\d+\]/gi, '');

        // Paragraphs & line breaks
        html = html
            .replace(/\n\n/g, '</p><p>')
            .replace(/\n/g, '<br>');

        return `<p>${html}</p>`;
    }

    // ── Référentiel des Sites Web Officiels (Interconnexion RAG & Réponse IA) ──
    async function initOfficialWebsitesReference() {
        if (adminWebsitesList && adminWebsitesList.length > 0) return adminWebsitesList;
        try {
            const local = safeStorage.getItem('procura_custom_websites');
            if (local && local !== 'undefined' && local !== 'null') {
                const parsed = JSON.parse(local);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    adminWebsitesList = parsed;
                    return adminWebsitesList;
                }
            }
            const res = await fetch('official_websites.json?v=20261017_v18');
            if (res.ok) {
                adminWebsitesList = await res.json();
                safeStorage.setItem('procura_custom_websites', adminWebsitesList);
            }
        } catch (e) {
            console.warn('[Websites] Échec initialisation des sites officiels pour le RAG:', e);
        }
        return adminWebsitesList || [];
    }

    function getRelevantOfficialWebsitesPrompt(userMessage, retrievedContextText = '') {
        if (!adminWebsitesList || !adminWebsitesList.length) return '';

        const fullText = (userMessage + ' ' + (retrievedContextText || '')).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const scored = [];

        adminWebsitesList.forEach(site => {
            if (!site.url) return;
            const country = (site.country || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
            const name = (site.name || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
            const cat = (site.category || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

            let score = 0;

            // 1. Détection par pays spécifique
            if (country && country !== 'afrique' && country !== 'international' && country !== 'uemoa' && country !== 'cedeao') {
                if (fullText.includes(country)) score += 20;
            } else if (country === 'uemoa' && fullText.includes('uemoa')) {
                score += 15;
            } else if (country === 'cedeao' && (fullText.includes('cedeao') || fullText.includes('ecowas'))) {
                score += 15;
            }

            // 2. Détection par nom ou acronyme d'institution
            if (name && fullText.includes(name)) score += 25;

            // Bailleurs & institutions
            if (fullText.includes('banque mondiale') || fullText.includes('world bank')) {
                if (name.includes('banque mondiale') || name.includes('world bank')) score += 30;
            }
            if (fullText.includes('bad') || fullText.includes('afdb') || fullText.includes('banque africaine')) {
                if (name.includes('bad') || name.includes('afdb')) score += 30;
            }
            if (fullText.includes('boad') || fullText.includes('banque ouest africaine')) {
                if (name.includes('boad')) score += 30;
            }
            if (fullText.includes('bid') || fullText.includes('isdb') || fullText.includes('banque islamique')) {
                if (name.includes('bid') || name.includes('isdb')) score += 30;
            }
            if (fullText.includes('afd') || fullText.includes('agence francaise')) {
                if (name.includes('afd')) score += 30;
            }

            // Régulateurs ARMP / ARCOP
            if (fullText.includes('armp') && name.includes('armp')) score += 10;
            if (fullText.includes('arcop') && name.includes('arcop')) score += 10;
            if (fullText.includes('recours') || fullText.includes('crd') || fullText.includes('contentieux') || fullText.includes('litige')) {
                if (cat.includes('regulation') || cat.includes('armp') || cat.includes('arcop')) score += 8;
            }

            if (score > 0) {
                scored.push({ site, score });
            }
        });

        // Si aucun pays spécifique n'est ciblé, proposer les portails de référence panafricains et généraux
        if (scored.length === 0) {
            const defaults = adminWebsitesList.filter(s => 
                s.url && (s.name.includes('Bass Consulting') || s.name.includes('Banque Mondiale') || s.name.includes('BOAD'))
            ).slice(0, 2);
            defaults.forEach(s => scored.push({ site: s, score: 1 }));
        }

        const topSites = scored
            .sort((a, b) => b.score - a.score)
            .slice(0, 3)
            .map(x => x.site);

        if (!topSites.length) return '';

        let prompt = "\n\n🌐 SITES WEB ET PORTAILS OFFICIELS (SOURCE SECONDAIRE — EN COMPLÉMENT SI NÉCESSAIRE) :\n";
        prompt += "Ces portails officiels interviennent STRICTEMENT EN 2e PRIORITÉ, à titre de complément pratique (pour vérifier les avis récents en direct, télécharger un formulaire ou introduire une procédure dématérialisée). La DOCUMENTATION OFFICIELLE indexée ci-dessus prime toujours et constitue ta source juridique n°1. Tu peux mentionner ces liens en fin d'analyse ou dans tes recommandations pratiques sous la forme [Nom du Portail](URL) si cela apporte un complément utile au décideur :\n";
        topSites.forEach(s => {
            prompt += `- [${s.name}](${s.url}) : ${s.category || 'Portail officiel'} (${s.country || 'Afrique'}) — ${s.description || 'Portail de vérification'}\n`;
        });
        return prompt;
    }

    // ── Gemini API — Streaming ──────────────────────────────────
    async function getBotResponse(userMessage) {
        addMessage('typing', 'bot');

        // Add user turn to history
        conversationHistory.push({
            role: 'user',
            parts: [{ text: userMessage }]
        });

        // Maintenir un historique glissant (max 6 messages / 3 tours) pour préserver le quota de tokens d'entrée
        if (conversationHistory.length > 6) {
            conversationHistory = conversationHistory.slice(-6);
        }

        // ── Vérification de l'accès au contenu selon le plan ──────
        const isSupportAdmin = currentUser && currentUser.email && currentUser.email.toLowerCase().trim() === 'support@bassentreprises.com';
        const currentPlan = isSupportAdmin ? 'annual' : (userProfile ? (userProfile.plan || 'free') : 'free');
        const testPhaseOpen = isTestPhaseActive();
        const allowsBailleurs = isSupportAdmin || testPhaseOpen || ['monthly', 'annual'].includes(currentPlan);
        const allowsMultiCountry = isSupportAdmin || testPhaseOpen || ['weekly', 'monthly', 'annual'].includes(currentPlan);

        // Bailleurs couverts par notre base documentaire (BM, BAD, BID, AFD, BOAD)
        const bailleurKeywords = [
            'banque mondiale', 'world bank', 'bank mondiale',
            'bad ', 'b.a.d', 'banque africaine', 'afdb',
            'boad', 'banque ouest-africaine',
            'afd ', 'agence française de developpement', 'agence francaise',
            'isdb', 'bid ', 'banque islamique', 'islamic development',
            'bidc', 'fmi', 'fonds monetaire', 'bailleur'
        ];
        const queryLower = userMessage.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const queryAboutBailleur = bailleurKeywords.some(kw => queryLower.includes(kw.normalize("NFD").replace(/[\u0300-\u036f]/g, "")));

        const planLabelsForMsg = { free: 'Gratuit', daily: 'Journalier', weekly: 'Hebdomadaire', monthly: 'Mensuel', annual: 'Annuel' };
        const currentPlanLabel = planLabelsForMsg[currentPlan] || currentPlan;

        // Recherche du contexte pertinent dans la base locale (RAG) avec Web Worker
        const retrievedContext = await searchKnowledgeAsync(userMessage);
        const relevantWebsitesBlock = getRelevantOfficialWebsitesPrompt(userMessage, retrievedContext);
        let dynamicSystemPrompt = SYSTEM_PROMPT;

        // Enregistrer automatiquement la question dans le Journal d'Audit Admin
        if (typeof window.logQueryToAudit === 'function') {
            window.logQueryToAudit(userMessage, retrievedContext);
        }

        // Cas 1 : Question sur les bailleurs mais plan ne les inclut pas
        if (queryAboutBailleur && !allowsBailleurs) {
            dynamicSystemPrompt += `\n\n⚠️ INSTRUCTION SPÉCIALE — RESTRICTION DE PLAN : L'utilisateur est abonné au plan "${currentPlanLabel}" qui ne comprend PAS l'accès aux documents des Institutions Financières Internationales. Notre base documentaire couvre : Banque Mondiale, BAD, BID (IsDB), AFD et BOAD — mais uniquement à partir du Plan Mensuel ou Annuel. Tu DOIS informer l'utilisateur poliment de cette limitation et l'inviter à upgrader son plan pour accéder à ces ressources. Propose-lui de reformuler sa question sur les réglementations nationales (ARMP Bénin, ARCOP Niger, ANRMP CI, etc.) qui sont incluses dans son plan actuel. N'invente aucune information sur les bailleurs.`;
        }
        // Cas 2 : Contexte documentaire trouvé (PRIORITÉ 1)
        else if (retrievedContext) {
            // 1ère Priorité : La documentation textuelle officielle indexée
            dynamicSystemPrompt += `\n\n${retrievedContext}`;

            // 2e Priorité : Complément des sites web officiels si nécessaire
            if (relevantWebsitesBlock) {
                dynamicSystemPrompt += relevantWebsitesBlock;
            }

            dynamicSystemPrompt += `\n\n🎯 DIRECTIVES DE RÉPONSE EXPERTE (HIÉRARCHIE STRICTE DES SOURCES) :
1. PRIORITÉ 1 ABSOLUE (DOCUMENTATION OFFICIELLE) : Ton analyse juridique, tes citations d'articles, tes délais et tes règles de procédure DOIVENT impérativement et prioritairement reposer sur les extraits documentaires ci-dessus (lois, décrets, directives de bailleurs, carrousels Bass Consulting). Ne mentionne JAMAIS les étiquettes internes « DOCUMENT 1 », « DOCUMENT 2 », etc. ; cite TOUJOURS le nom juridique réel du texte (ex: *« Selon le Code des marchés publics... »*, *« Aux termes du Décret n°... »*, *« Conformément au Règlement de la Banque Mondiale... »*).
2. PRIORITÉ 2 (COMPLÉMENT SITES WEB SI NÉCESSAIRE) : Les portails officiels listés ci-dessus interviennent UNIQUEMENT EN COMPLÉMENT pour orienter le professionnel vers les portails de dématérialisation, les avis récents ou les formulaires types en ligne. Tu peux insérer ces liens cliquables [Nom](URL) en fin de réponse ou dans tes démarches opérationnelles si cela apporte une valeur ajoutée concrète.
3. Développe une réponse complète, claire, pédagogique et directement opérationnelle pour le professionnel.
4. Reste parfaitement dans le cadre de la question posée (zéro hors-sujet).
5. Fournis des recommandations pratiques concrètes signées Bass Consulting.`;
        }
        // Cas 3 : Contexte documentaire général
        else {
            if (relevantWebsitesBlock) {
                dynamicSystemPrompt += relevantWebsitesBlock;
            }

            dynamicSystemPrompt += `\n\n🎯 DIRECTIVES DE RÉPONSE EXPERTE :
1. Réponds avec rigueur, pédagogie et clarté en mobilisant tes compétences expertes en commande publique, droit des marchés publics et doctrine de Bass Consulting.
2. Définis clairement les sigles, notions, procédures ou comparaisons demandées. Si un sigle a un sens sectoriel particulier (santé, infrastructures, informatique), explicite-le et mets-le en perspective avec les systèmes généraux de passation (SIGMAP, STEP, e-Procurement).
3. Reste parfaitement dans le cadre de la question posée (zéro hors-sujet).
4. Fournis des recommandations pratiques concrètes signées Bass Consulting, complétées si nécessaire par les liens des portails officiels utiles.`;
        }

        const isVercel = !isLocalhost;

        // No API key → use offline fallback (only check locally, as on Vercel the key is securely fetched in the backend proxy)
        if (!isVercel && (!GEMINI_API_KEY || GEMINI_API_KEY === 'VOTRE_CLE_API_GEMINI_ICI' || GEMINI_API_KEY === 'VOTRE_CLE_API_ICI')) {
            const fallback = getFallbackResponse(userMessage);
            showBotMessage(fallback);
            conversationHistory.push({ role: 'model', parts: [{ text: fallback }] });
            return;
        }

        const body = {
            system_instruction: {
                parts: [{ text: dynamicSystemPrompt }]
            },
            contents: conversationHistory,
            generationConfig: {
                temperature: 0.1,
                maxOutputTokens: 8192,
                topP: 0.85
            }
        };

        try {
            // Use streamGenerateContent for real-time streaming (call secure Vercel Edge Function in prod, direct Google API in dev)
            const url = isVercel 
                ? '/api/gemini'
                : `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:streamGenerateContent?alt=sse&key=${GEMINI_API_KEY}`;

            // Récupérer le jeton de session pour authentifier la requête vers le proxy IA
            let authHeader = '';
            try {
                if (supabase && supabase.auth) {
                    const session = (await supabase.auth.getSession()).data?.session;
                    if (session?.access_token) authHeader = 'Bearer ' + session.access_token;
                }
            } catch (_) {}

            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(authHeader ? { 'Authorization': authHeader } : {})
                },
                body: JSON.stringify(body)
            });

            if (!res.ok) {
                let errorMsg = `HTTP ${res.status}`;
                try {
                    const err = await res.json();
                    errorMsg = err.error?.message || err.message || JSON.stringify(err);
                } catch (_) {
                    try {
                        const rawText = await res.text();
                        errorMsg = rawText.slice(0, 150) || errorMsg;
                    } catch (__) {}
                }
                throw new Error(errorMsg);
            }

            // Remove typing indicator and create the bot message bubble
            const indicator = document.getElementById('typingIndicator');
            if (indicator) indicator.remove();

            const messageDiv = document.createElement('div');
            messageDiv.className = 'message bot';
            const avatar = document.createElement('div');
            avatar.className = 'message-avatar';
            avatar.innerHTML = '<i data-lucide="bot"></i>';
            const content = document.createElement('div');
            content.className = 'message-content streaming';
            messageDiv.appendChild(avatar);
            messageDiv.appendChild(content);
            chatHistory.appendChild(messageDiv);
            lucide.createIcons({ root: messageDiv });
            messageDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });

            // Stream the response
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let fullText = '';
            let buffer = '';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop(); // keep incomplete line in buffer

                for (const line of lines) {
                    if (line.startsWith('data: ')) {
                        const jsonStr = line.slice(6).trim();
                        if (!jsonStr || jsonStr === '[DONE]') continue;
                        try {
                            const chunk = JSON.parse(jsonStr);
                            const text = chunk.candidates?.[0]?.content?.parts?.[0]?.text || chunk.choices?.[0]?.delta?.content || '';
                            if (text) {
                                fullText += text;
                                content.innerHTML = renderMarkdown(fullText);
                            }
                        } catch (_) { /* skip malformed chunks */ }
                    }
                }
            }

            // Finalize
            content.classList.remove('streaming');

            // ── Increment question counter ──
            questionsUsed++;
            safeStorage.setItem('procura_q_count', questionsUsed);
            safeStorage.setItem('procura_last_date', getWatDateKey());
            
            // Synchroniser le compteur de questions dans Supabase si l'utilisateur est connecté
            if (supabase && currentUser) {
                try {
                    const activePlan = (userProfile && userProfile.plan) ? userProfile.plan.toLowerCase() : 'free';
                    const updateData = activePlan === 'free'
                        ? { questions_asked: questionsUsed, updated_at: new Date().toISOString() }
                        : { questions_asked: questionsUsed };
                    await supabase
                        .from('profiles')
                        .update(updateData)
                        .eq('id', currentUser.id);
                } catch (dbErr) {
                    console.error("Erreur lors de la mise à jour des questions dans la base de données :", dbErr);
                }
            }

            updateCounter();

            // Si le quota est maintenant épuisé, afficher un message d'invitation aux plans
            if (!hasAccess()) {
                addUpgradePromptMessage();
                lockInput();
            }

            conversationHistory.push({
                role: 'model',
                parts: [{ text: fullText }]
            });
            if (conversationHistory.length > 6) {
                conversationHistory = conversationHistory.slice(-6);
            }
            chatInput.focus({ preventScroll: true });

        } catch (err) {
            console.error('PROCURA AI error:', err);

            // Retirer le message utilisateur non répondu pour ne pas polluer l'historique lors d'un nouvel essai
            if (conversationHistory.length > 0 && conversationHistory[conversationHistory.length - 1].role === 'user') {
                conversationHistory.pop();
            }
            
            // Repli automatique en local uniquement si une clé directe est configurée
            const activeApiKey = (!isVercel && typeof GEMINI_API_KEY === 'string' && GEMINI_API_KEY.startsWith('AIzaSy')) ? GEMINI_API_KEY : '';
            if (activeApiKey) {
                console.warn("[PROCURA] Échec du backend proxy Vercel. Basculement transparent vers l'API directe Google...");
                try {
                    const fallbackUrl = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${activeApiKey}`;
                    
                    const res2 = await fetch(fallbackUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(body)
                    });
                    
                    if (res2.ok) {
                        const responseData = await res2.json();
                        const text = responseData.candidates?.[0]?.content?.parts?.[0]?.text || '';
                        
                        if (text) {
                            showBotMessage(text);
                            conversationHistory.push({ role: 'user', parts: [{ text: userMessage }] });
                            conversationHistory.push({ role: 'model', parts: [{ text: text }] });
                            if (conversationHistory.length > 6) conversationHistory = conversationHistory.slice(-6);
                            
                            questionsUsed++;
                            safeStorage.setItem('procura_q_count', questionsUsed);
                            if (supabase && currentUser) {
                                supabase.from('profiles').update({ questions_asked: questionsUsed }).eq('id', currentUser.id).then(() => {});
                            }
                            updateCounter();
                            return; // Réponse réussie avec succès via le repli résilient
                        }
                    }
                } catch (fallbackErr) {
                    console.error("[PROCURA] Repli direct échoué:", fallbackErr);
                }
            }

            const isLeakedKey = err.message && (
                err.message.toLowerCase().includes('leaked') ||
                err.message.toLowerCase().includes('api_key_invalid') ||
                err.message.toLowerCase().includes('api key not valid')
            );

            const isQuotaError = err.message && (
                err.message.toLowerCase().includes('quota') ||
                err.message.includes('429') ||
                err.message.toLowerCase().includes('rate') ||
                err.message.toLowerCase().includes('resourceexhausted')
            );

            if (isLeakedKey) {
                showBotMessage(
                    `## 🔑 Clé API Gemini révoquée (Sécurité Google)\n\nGoogle a automatiquement désactivé cette clé API après avoir détecté qu'elle avait fuité publiquement.\n\n**Action requise :**\n1. Rendez-vous sur [Google AI Studio](https://aistudio.google.com/app/apikey) et générez une nouvelle clé.\n2. Ajoutez-la dans votre dashboard **Vercel -> Settings -> Environment Variables** sous le nom \`GEMINI_API_KEY\`.\n3. Redéployez votre application.`
                );
            } else if (isQuotaError) {
                showBotMessage(
                    `## ⏳ Quota temporaire atteint (Rate Limit)\n\nL'API a reçu un volume important de texte sur une courte durée et a temporairement suspendu les requêtes.\n\n**Détail :** ${err.message}\n\n---\n💡 **Veuillez patienter 20 à 30 secondes** puis reposez votre question.`
                );
            } else {
                showBotMessage(
                    `## ⚠️ Erreur de connexion\n\nImpossible de joindre le service PROCURA AI.\n\n**Détail :** ${err.message}\n\n---\n💡 Désactivez votre bloqueur de publicité ou contactez Bass Consulting.`
                );
            }
        }
    }

    function showBotMessage(text) {
        const indicator = document.getElementById('typingIndicator');
        if (indicator) indicator.remove();
        addMessage(text, 'bot');
        chatInput.focus({ preventScroll: true });
    }

    // ── Fallback offline (sans clé API) ───────────────────────
    function getFallbackResponse(userMessage) {
        const q = userMessage.toLowerCase();

        if (q.includes('marché public') && (q.includes("c'est quoi") || q.includes("qu'est") || q.includes('définition') || q.includes('definition'))) {
            return `## 1. Définition\n\nUn **marché public** est un contrat écrit passé à titre onéreux entre une **Autorité Contractante** (État, collectivité, établissement public) et un **opérateur économique** (entreprise, prestataire, fournisseur), en vue de réaliser des travaux, fournir des biens ou des services.\n\n## 2. Base légale\n\n**Article 1er :** *"Au sens de la présente loi, un marché public est un contrat écrit, passé par lequel une ou plusieurs autorités contractantes s'engagent envers un ou plusieurs opérateurs économiques à réaliser des travaux, à fournir des biens ou des services moyennant rémunération."*\n*(Loi n°2020-26 du 29 sept. 2020 — Togo/ARCOP, Titre I, Chapitre I, Art. 1)*\n\n## 3. Les 3 catégories\n\n- **Marchés de Travaux** : construction, réhabilitation, génie civil, routes\n- **Marchés de Fournitures** : acquisition de biens, équipements, matériels\n- **Marchés de Services** : prestations intellectuelles (études, audit, conseil) et services courants (gardiennage, nettoyage)\n\n## 4. Mise en œuvre pratique\n\n- L'autorité contractante identifie un besoin et le planifie dans le PPMP\n- Elle prépare le DAO et lance l'appel d'offres au Journal des marchés publics\n- Les soumissionnaires déposent leurs offres dans les délais\n- La commission d'évaluation analyse les offres selon des critères objectifs\n- Le marché est attribué, signé, exécuté et réceptionné\n\n---\n💡 Pour une analyse approfondie, connectez-vous à votre espace PROCURA.`;
        }

        if (q.includes("appel d'offre") || q.includes('soumission') || q.includes('soumissionner')) {
            return `## Structure d'un DAO (Dossier d'Appel d'Offres)\n\nEn zone UEMOA/ARCOP, un DAO comprend :\n\n- **Volume 1 — Instructions** : Avis d'Appel d'Offres, Instructions aux Candidats (IC), Données Particulières (DPAO)\n- **Volume 2 — Cahier des charges** : CCTP (Clauses Techniques), CCAP (Clauses Administratives et Financières)\n- **Volume 3 — Formulaires** : Lettre de soumission, BPU, DQE, actes d'engagement, modèles de cautions\n\n## Points de vigilance critiques\n\n- Visite de site obligatoire → absence = **rejet immédiat**\n- Garantie de Soumission : 1 à 3% du montant de l'offre\n- Date et heure limite de dépôt à respecter scrupuleusement\n- Validité des offres selon DPAO (généralement 90 à 120 jours)\n\n---\n💡 Pour une analyse approfondie, connectez-vous à votre espace PROCURA.`;
        }

        if (q.includes('recours') || q.includes('contester') || q.includes('plainte')) {
            return `## Procédure de recours (Zone ARCOP/UEMOA)\n\n**Étape 1 — Recours Gracieux**\nDélai : **5 jours ouvrables** après publication des résultats provisoires\nDestinataire : Autorité Contractante par courrier recommandé\n\n**Étape 2 — Recours devant le CRD**\nSi pas de réponse sous **3 jours** ou réponse insatisfaisante :\nDélai : **2 jours ouvrables** pour saisir le CRD de l'ARMP/ARCOP\nLe CRD dispose de **5 jours** pour statuer\n\n**⚠️ Effet suspensif** : la signature du marché est bloquée jusqu'à la décision\n\n**Étape 3 — Recours juridictionnel**\nEn dernier ressort : tribunal administratif compétent\n\n---\n💡 Pour une analyse approfondie, connectez-vous à votre espace PROCURA.`;
        }

        if (q.includes('garantie') || q.includes('caution')) {
            return `## Les garanties dans les marchés publics\n\n- **Garantie de Soumission (Bid Bond)** : 1-3% du montant de l'offre — garantit le sérieux de la candidature\n- **Garantie de Bonne Exécution (Performance Bond)** : 5-10% du marché — remise à la signature\n- **Garantie de Restitution d'Avance** : égale à l'avance reçue — amortie avec les décomptes\n- **Retenue de garantie** : 5-10% prélevés sur chaque paiement — libérée à la réception définitive\n\n---\n💡 Pour une analyse approfondie, connectez-vous à votre espace PROCURA.`;
        }

        if (q.includes('seuil') || q.includes('montant') || q.includes('plafond')) {
            return `## Seuils de passation des marchés publics\n\n**Exemple — Togo (ARCOP, Décret n°2020-091)**\n\n- Moins de 5M FCFA : Bon de commande\n- 5M à 25M FCFA : Demande de Cotation (DC) — 3 fournisseurs minimum\n- 25M à 200M FCFA : Appel d'Offres National (AON)\n- Au-dessus de 200M FCFA : Appel d'Offres International (AOI)\n\n⚠️ Ces seuils varient selon les pays et sont révisés par décret. Précisez votre pays pour les valeurs exactes.\n\n---\n💡 Pour une analyse approfondie, connectez-vous à votre espace PROCURA.`;
        }

        // Generic fallback
        return `## Votre question : "${userMessage}"\n\nPour obtenir une réponse technique précise et en temps réel sur ce sujet, la clé API PROCURA AI doit être activée.\n\nContactez **Bass Consulting** (www.bassconsulting.africa) pour configurer l'assistant intelligent complet.\n\n---\n💡 Connectez-vous à votre espace PROCURA pour accéder à toutes les fonctionnalités.`;
    }

    // ==========================================================================
    // ESPACE ADMINISTRATION & JOURNAL D'AUDIT EN TEMPS RÉEL
    // ==========================================================================
    let selectedAdminFile = null;

    window.openAdminDashboard = function() {
        const isAdmin = currentUser && currentUser.email && currentUser.email.toLowerCase().trim() === 'support@bassentreprises.com';
        if (!isAdmin) {
            alert("Accès refusé. L'Espace Administration est strictement réservé au compte support@bassentreprises.com.");
            return;
        }
        const overlay = document.getElementById('adminOverlay');
        if (overlay) {
            overlay.classList.remove('hidden');
            window.renderAuditLogs();
            window.renderCategoryBreakdown();
            window.loadAndRenderDocCatalog();
            window.loadAndRenderAdminUsers();
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }
    };

    window.closeAdminDashboard = function() {
        const overlay = document.getElementById('adminOverlay');
        if (overlay) {
            overlay.classList.add('hidden');
        }
    };

    window.switchAdminTab = function(tabId) {
        const tabs = ['audit', 'docs', 'users', 'websites'];
        tabs.forEach(t => {
            const btn = document.getElementById(`tabBtn${t.charAt(0).toUpperCase() + t.slice(1)}`);
            const content = document.getElementById(`tab${t.charAt(0).toUpperCase() + t.slice(1)}`);
            if (btn && content) {
                if (t === tabId) {
                    btn.classList.add('active');
                    content.classList.remove('hidden');
                    content.classList.add('active');
                } else {
                    btn.classList.remove('active');
                    content.classList.add('hidden');
                    content.classList.remove('active');
                }
            }
        });
        if (tabId === 'docs') {
            window.loadAndRenderDocCatalog();
        } else if (tabId === 'users') {
            window.loadAndRenderAdminUsers();
        } else if (tabId === 'websites') {
            window.loadAndRenderWebsites();
        }
        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    window.logQueryToAudit = function(userQuery, contextStr) {
        try {
            let logs = JSON.parse(safeStorage.getItem('procura_audit_logs') || '[]');
            
            let sourcesFound = [];
            if (contextStr) {
                const matches = contextStr.match(/--- SOURCE \d+ : (.*?) \[Catégorie: (.*?)\]/g);
                if (matches) {
                    sourcesFound = matches.map(m => {
                        return m.replace(/--- SOURCE \d+ : /, '').trim();
                    });
                }
            }

            const country = (currentUser && currentUser.user_metadata && currentUser.user_metadata.country) 
                ? currentUser.user_metadata.country 
                : 'Bénin / Général';

            const newLog = {
                id: 'log_' + Date.now() + '_' + Math.floor(Math.random()*1000),
                timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                date: new Date().toLocaleDateString('fr-FR'),
                query: userQuery,
                country: country,
                sources: sourcesFound.length > 0 ? sourcesFound.slice(0, 2).join(' | ') : 'Documentation Officielle générale',
                user: currentUser ? currentUser.email : 'Visiteur'
            };

            logs.unshift(newLog);
            if (logs.length > 100) logs.pop();
            safeStorage.setItem('procura_audit_logs', JSON.stringify(logs));

            // Refresh table if admin overlay is open
            const adminOverlay = document.getElementById('adminOverlay');
            if (adminOverlay && !adminOverlay.classList.contains('hidden')) {
                window.renderAuditLogs();
            }
        } catch (e) {
            console.error("Audit log error:", e);
        }
    };

    window.renderAuditLogs = function() {
        let logs = JSON.parse(safeStorage.getItem('procura_audit_logs') || '[]');
        
        // Populate default initial audit logs if empty
        if (logs.length === 0) {
            logs = [
                {
                    id: 'log_def_1',
                    timestamp: '08:14',
                    date: new Date().toLocaleDateString('fr-FR'),
                    query: "C'est quoi la dernière édition du règlement de la banque mondiale ?",
                    country: "Banque Mondiale",
                    sources: "Regulations-Summary-of-Revisions-Sep-2025-FRENCH.pdf (Septième Édition 2025)",
                    user: "support@bassentreprises.com"
                },
                {
                    id: 'log_def_2',
                    timestamp: '08:09',
                    date: new Date().toLocaleDateString('fr-FR'),
                    query: "Quelle est la différence entre un addendum et un avenant en marchés publics ?",
                    country: "Carrousels Pédagogiques",
                    sources: "Carrousel Pédagogique Bass Consulting — ADDENDUM ET AVENANT.pdf",
                    user: "j.kouassi@armp.ci"
                },
                {
                    id: 'log_def_3',
                    timestamp: '07:45',
                    date: new Date().toLocaleDateString('fr-FR'),
                    query: "C'est quoi le SIGMAP et comment s'effectue le dépôt électronique des offres au Bénin ?",
                    country: "Bénin",
                    sources: "Code des Marchés Publics Bénin / Décret E-Procurement ARMP 2025",
                    user: "aichatou.m@boad.org"
                },
                {
                    id: 'log_def_4',
                    timestamp: '07:22',
                    date: new Date().toLocaleDateString('fr-FR'),
                    query: "Quelles sont les 21 erreurs fatales à éviter lors de la préparation d'un DAO ?",
                    country: "Carrousels Pédagogiques",
                    sources: "Carrousel Pédagogique Bass Consulting — 21 ERREURS FATALES DANS UN APPEL D'OFFRES.pdf",
                    user: "k.dossou@infra.bj"
                }
            ];
            safeStorage.setItem('procura_audit_logs', JSON.stringify(logs));
        }

        const totalQueriesEl = document.getElementById('statTotalQueries');
        if (totalQueriesEl) totalQueriesEl.textContent = logs.length;

        const tbody = document.getElementById('auditLogsTbody');
        if (!tbody) return;

        tbody.innerHTML = '';
        logs.forEach(log => {
            const tr = document.createElement('tr');
            tr.className = 'query-log-row';
            tr.innerHTML = `
                <td><span style="font-weight:600; color:#cbd5e1;">${log.timestamp}</span> <br><small style="color:#64748b;">${log.date}</small></td>
                <td><span class="admin-badge blue">${escapeHtml(log.country)}</span></td>
                <td style="max-width:320px; font-weight:500; color:#f8fafc;">${escapeHtml(log.query)}</td>
                <td style="max-width:280px; font-size:0.82rem; color:#94a3b8;"><i data-lucide="file-check" style="width:14px; height:14px; color:var(--color-gold); vertical-align:middle;"></i> ${escapeHtml(log.sources)}</td>
                <td>
                    <button class="admin-btn-gold" style="padding:0.35rem 0.65rem; font-size:0.75rem;" onclick="window.showAdminQueryDetail(this)" data-user="${escapeHtml(log.user)}" data-date="${escapeHtml(log.date)}" data-time="${escapeHtml(log.timestamp)}" data-query="${escapeHtml(log.query)}">
                        <i data-lucide="eye"></i> Détails
                    </button>
                </td>
            `;
            tbody.appendChild(tr);
        });

        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    window.filterAuditLogs = function() {
        const input = document.getElementById('auditSearchInput').value.toLowerCase();
        const countryFilter = document.getElementById('auditCountryFilter').value.toLowerCase();
        const rows = document.querySelectorAll('#auditLogsTbody tr');

        rows.forEach(row => {
            const text = row.textContent.toLowerCase();
            const matchesText = !input || text.includes(input);
            const matchesCountry = !countryFilter || text.includes(countryFilter);
            if (matchesText && matchesCountry) {
                row.style.display = '';
            } else {
                row.style.display = 'none';
            }
        });
    };

    const PROCURA_SUPABASE_URL = 'https://yhutkoevddnydlvoqeqj.supabase.co';
    const PROCURA_ANON_KEY = 'sb_publishable__joMXcg0O_T1FSwR_3241g_x0MSmaqJ';

    // ── Helpers REST Supabase direct (contourne le proxy Vercel pour les appels admin) ──
    async function sbDocFetch(method, urlSuffix, body) {
        const headers = {
            'apikey': PROCURA_ANON_KEY,
            'Authorization': 'Bearer ' + PROCURA_ANON_KEY,
            'Content-Type': 'application/json',
            'Prefer': method === 'POST' ? 'return=representation' : 'return=minimal'
        };
        const opts = { method, headers };
        if (body !== undefined) opts.body = JSON.stringify(body);
        const res = await fetch(PROCURA_SUPABASE_URL + '/rest/v1/' + urlSuffix, opts);
        return res;
    }

    window.toggleUploadDocSection = function() {
        const section = document.getElementById('adminUploadSection');
        if (section) {
            section.classList.toggle('hidden');
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }
    };

    function getDocCategoryBadge(category) {
        const cat = category || 'Général';
        const lower = cat.toLowerCase();
        let cls = 'country';

        if (lower.includes('banque mondiale') || lower.includes('bad') || lower.includes('bid') || lower.includes('afd') || lower.includes('boad') || lower.includes('uemoa')) {
            cls = 'institution';
        }
        else if (lower.includes('emploi') || lower.includes('recrutement')) {
            cls = 'employment';
        }
        else if (lower.includes('carrousel')) {
            cls = 'institution';
        }
        else if (lower.includes('audit') || lower.includes('durable') || lower.includes('autres') || lower.includes('général')) {
            cls = 'theme';
        }

        return `<span class="doc-category-tag ${cls}">${escapeHtml(cat)}</span>`;
    }

    function populateDocCategoryFilter() {
        const sel = document.getElementById('docCategoryFilter');
        if (!sel || !adminDocCatalog) return;
        const currentVal = sel.value;

        const counts = {};
        adminDocCatalog.forEach(d => {
            const cat = d.category || 'Général';
            counts[cat] = (counts[cat] || 0) + 1;
        });

        const PAYS = ['Bénin', 'Burkina Faso', 'Cameroun', 'Centrafrique', 'Congo', "Côte d'Ivoire", 'Gabon', 'Guinée', 'Mali', 'Mauritanie', 'Niger', 'RDC (Congo-Kinshasa)', 'Sénégal', 'Tchad', 'Togo'];
        const BAILLEURS = ['Banque Mondiale', 'BAD (Banque Africaine de Développement)', 'BID (Banque Islamique de Développement)', 'AFD (Agence Française de Développement)', 'BOAD (Banque Ouest-Africaine de Développement)', 'UEMOA'];

        let html = `<option value="">Tous les répertoires (${adminDocCatalog.length} documents)</option>`;

        html += `<optgroup label="── PAYS D'AFRIQUE ──">`;
        PAYS.forEach(p => {
            const count = counts[p] || 0;
            if (count > 0) {
                html += `<option value="${escapeHtml(p)}">${escapeHtml(p)} (${count})</option>`;
            }
        });
        html += `</optgroup>`;

        html += `<optgroup label="── BAILLEURS & INSTITUTIONS ──">`;
        BAILLEURS.forEach(b => {
            const count = counts[b] || 0;
            if (count > 0) {
                html += `<option value="${escapeHtml(b)}">${escapeHtml(b)} (${count})</option>`;
            }
        });
        html += `</optgroup>`;

        html += `<optgroup label="── THÉMATIQUES & AUTRES ──">`;
        Object.keys(counts).sort().forEach(k => {
            if (!PAYS.includes(k) && !BAILLEURS.includes(k)) {
                html += `<option value="${escapeHtml(k)}">${escapeHtml(k)} (${counts[k]})</option>`;
            }
        });
        html += `</optgroup>`;

        sel.innerHTML = html;
        if (currentVal) sel.value = currentVal;
    }

    // ── Chargement du catalogue (Référence indexée + synchronisation Supabase) ──
    window.loadAndRenderDocCatalog = async function(force = false) {
        if (!force && adminDocCatalog !== null) {
            // Déjà chargé — on re-filtre et re-rend
            window.renderCategoryBreakdown();
            window.filterDocCatalog();
            return;
        }

        if (force) {
            adminDocCatalog = null;
        }

        const countDisplay = document.getElementById('catalogCountDisplay');
        if (countDisplay) countDisplay.innerHTML = 'Chargement et synchronisation du catalogue...';

        // 1. Charger immédiatement le catalogue local indexé pour affichage instantané
        let localCatalog = [];
        const catalogMap = new Map();
        try {
            const res = await fetch('documents_catalog.json?v=20261008_v17');
            if (res.ok) {
                localCatalog = await res.json();
                localCatalog.forEach(d => {
                    if (d.filename) catalogMap.set(d.filename.toLowerCase(), d);
                    if (d.title) catalogMap.set(d.title.toLowerCase(), d);
                });
            }
        } catch (catErr) {
            console.warn('[Admin] Erreur fetch documents_catalog.json:', catErr);
        }

        // Récupérer les documents personnalisés sauvegardés localement
        let savedCustomDocs = [];
        try {
            savedCustomDocs = JSON.parse(safeStorage.getItem('procura_custom_documents') || '[]');
            if (!Array.isArray(savedCustomDocs)) savedCustomDocs = [];
        } catch (_) {}

        // Si nous avons le catalogue local, l'afficher IMMÉDIATEMENT (zéro attente)
        if (localCatalog.length > 0 || savedCustomDocs.length > 0) {
            const initialList = [...savedCustomDocs];
            const seenInitialKeys = new Set(savedCustomDocs.map(d => (d.filename || d.title || '').toLowerCase()));

            localCatalog.forEach(d => {
                const k1 = (d.filename || '').toLowerCase();
                const k2 = (d.title || '').toLowerCase();
                if (!seenInitialKeys.has(k1) && !seenInitialKeys.has(k2)) {
                    initialList.push({
                        ...d,
                        chunks: d.chunks > 0 ? d.chunks : 1
                    });
                }
            });

            adminDocCatalog = initialList;
            docSourceIsSupabase = false;
            populateDocCategoryFilter();
            const countFormatted = adminDocCatalog.length.toLocaleString('fr-FR');
            const statEl = document.getElementById('statCatalogDocs');
            if (statEl) statEl.textContent = countFormatted;
            const subCountEl = document.getElementById('docSubtitleCount');
            if (subCountEl) subCountEl.textContent = countFormatted;
            const sideDocPill = document.getElementById('sideDocCountPill');
            if (sideDocPill) sideDocPill.textContent = countFormatted;
            window.renderCategoryBreakdown();
            window.filterDocCatalog();
            updateTotalRAGChunkCounters(calculateTotalDocChunks(adminDocCatalog));
        }

        // 2. Synchronisation Supabase avec pagination (PostgREST plafonne à 1000 items max)
        let supabaseDocs = [];
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 7000);

            const headers = {
                'apikey': PROCURA_ANON_KEY,
                'Authorization': 'Bearer ' + PROCURA_ANON_KEY,
                'Content-Type': 'application/json'
            };
            // Interroger les pages en parallèle pour récupérer la totalité des 1 474+ documents
            const [res1, res2] = await Promise.all([
                fetch(`${PROCURA_SUPABASE_URL}/rest/v1/procura_documents?select=*&is_active=eq.true&order=created_at.desc&offset=0&limit=1000`, {
                    headers,
                    signal: controller.signal
                }),
                fetch(`${PROCURA_SUPABASE_URL}/rest/v1/procura_documents?select=*&is_active=eq.true&order=created_at.desc&offset=1000&limit=1000`, {
                    headers,
                    signal: controller.signal
                })
            ]);
            clearTimeout(timeoutId);

            const batch1 = res1.ok ? await res1.json() : [];
            const batch2 = res2.ok ? await res2.json() : [];
            if (Array.isArray(batch1)) supabaseDocs.push(...batch1);
            if (Array.isArray(batch2)) supabaseDocs.push(...batch2);
        } catch (sbErr) {
            console.warn('[Admin] Supabase en timeout ou inaccessible, catalogue local maintenu actif:', sbErr);
        }

        // 3. Fusion intelligente si Supabase a renvoyé des documents
        if (supabaseDocs.length > 0) {
            const mergedList = [];
            const seenKeys = new Set();

            supabaseDocs.forEach(d => {
                const fileKey = (d.filename || '').toLowerCase();
                const titleKey = (d.title || '').toLowerCase();
                const localMatch = catalogMap.get(fileKey) || catalogMap.get(titleKey);

                const validChunks = (d.chunks && d.chunks > 0) 
                    ? d.chunks 
                    : (localMatch ? localMatch.chunks : 1);

                const validPreview = (d.first_page_preview && !d.first_page_preview.startsWith('['))
                    ? d.first_page_preview
                    : (localMatch ? localMatch.first_page_preview : `Document officiel ${d.title} (${d.category})`);

                mergedList.push({
                    id: d.id,
                    title: d.title,
                    filename: d.filename || d.title,
                    category: d.category,
                    path: d.path || (localMatch ? localMatch.path : ''),
                    chunks: validChunks,
                    storage_url: d.storage_url || '',
                    first_page_preview: validPreview
                });

                if (fileKey) seenKeys.add(fileKey);
                if (titleKey) seenKeys.add(titleKey);
            });

            // Compléter avec les documents locaux
            localCatalog.forEach(d => {
                const fileKey = (d.filename || '').toLowerCase();
                const titleKey = (d.title || '').toLowerCase();
                if (!seenKeys.has(fileKey) && !seenKeys.has(titleKey)) {
                    mergedList.push({
                        ...d,
                        chunks: d.chunks > 0 ? d.chunks : 1
                    });
                }
            });

            // Compléter avec les documents personnalisés locaux si absents de Supabase
            savedCustomDocs.forEach(d => {
                const fileKey = (d.filename || '').toLowerCase();
                const titleKey = (d.title || '').toLowerCase();
                if (!seenKeys.has(fileKey) && !seenKeys.has(titleKey)) {
                    mergedList.unshift(d);
                    if (fileKey) seenKeys.add(fileKey);
                    if (titleKey) seenKeys.add(titleKey);
                }
            });

            adminDocCatalog = mergedList;
            docSourceIsSupabase = true;
            populateDocCategoryFilter();
            const countFormatted = adminDocCatalog.length.toLocaleString('fr-FR');
            const statEl = document.getElementById('statCatalogDocs');
            if (statEl) statEl.textContent = countFormatted;
            const subCountEl = document.getElementById('docSubtitleCount');
            if (subCountEl) subCountEl.textContent = countFormatted;
            const sideDocPill = document.getElementById('sideDocCountPill');
            if (sideDocPill) sideDocPill.textContent = countFormatted;
            window.renderCategoryBreakdown();
            window.filterDocCatalog();
            updateTotalRAGChunkCounters(calculateTotalDocChunks(adminDocCatalog));
            syncDocCatalogToSearchWorker();
        } else if (!adminDocCatalog || adminDocCatalog.length === 0) {
            const fallbackList = [...savedCustomDocs];
            localCatalog.forEach(d => {
                fallbackList.push({
                    ...d,
                    chunks: d.chunks > 0 ? d.chunks : 1
                });
            });
            adminDocCatalog = fallbackList;
            docSourceIsSupabase = false;
            populateDocCategoryFilter();
            window.renderCategoryBreakdown();
            window.filterDocCatalog();
            updateTotalRAGChunkCounters(calculateTotalDocChunks(adminDocCatalog));
            syncDocCatalogToSearchWorker();
        }
    };

    // ── Amorçage initial : insère les 673 docs JSON dans Supabase par lots ──
    async function seedDocCatalogToSupabase() {
        const countDisplay = document.getElementById('catalogCountDisplay');
        if (countDisplay) countDisplay.innerHTML = 'Amorçage de la base Supabase en cours... (1ère utilisation)';
        try {
            const res = await fetch('documents_catalog.json');
            if (!res.ok) throw new Error('JSON introuvable');
            const jsonDocs = await res.json();

            const BATCH = 100;
            let inserted = 0;
            for (let i = 0; i < jsonDocs.length; i += BATCH) {
                const batch = jsonDocs.slice(i, i + BATCH).map(d => ({
                    title: d.title || d.filename || 'Document sans titre',
                    filename: d.filename || '',
                    category: d.category || 'Général',
                    path: d.path || '',
                    chunks: d.chunks || 0,
                    storage_url: '',
                    first_page_preview: d.first_page_preview || ''
                }));
                const r = await sbDocFetch('POST', 'procura_documents', batch);
                if (r.ok) inserted += batch.length;
                else console.warn('[Seed] Lot ' + i + ' échoué:', await r.text());
                if (countDisplay) countDisplay.innerHTML = `Amorçage en cours... ${Math.min(i + BATCH, jsonDocs.length)}/${jsonDocs.length} docs`;
            }
            console.log(`[Admin] Amorçage terminé : ${inserted} docs insérés dans Supabase`);
        } catch (err) {
            console.error('[Admin] Échec amorçage:', err);
        }
        // Recharger depuis Supabase après le seed
        adminDocCatalog = null;
        await window.loadAndRenderDocCatalog();
    }

    window.filterDocCatalog = function() {
        if (!adminDocCatalog) return;
        const norm = (s) => (s || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

        const query = norm(document.getElementById('docSearchInput')?.value || '');
        const categoryFilter = norm(document.getElementById('docCategoryFilter')?.value || '');

        filteredDocCatalog = adminDocCatalog.filter(doc => {
            const titleNorm = norm(doc.title);
            const fileNorm = norm(doc.filename);
            const catNorm = norm(doc.category);

            const titleMatch = !query || titleNorm.includes(query) || fileNorm.includes(query);
            const catMatch = !categoryFilter || catNorm.includes(categoryFilter) || categoryFilter.includes(catNorm);
            return titleMatch && catMatch;
        });

        currentDocCatalogPage = 1;
        window.renderDocCatalog();
    };

    window.renderDocCatalog = function() {
        const tbody = document.getElementById('docCatalogTbody');
        const countDisplay = document.getElementById('catalogCountDisplay');
        const prevBtn = document.getElementById('btnPrevPageDocs');
        const nextBtn = document.getElementById('btnNextPageDocs');
        if (!tbody) return;

        const total = filteredDocCatalog.length;
        const totalPages = Math.ceil(total / DOCS_PAGE_SIZE) || 1;
        if (currentDocCatalogPage > totalPages) currentDocCatalogPage = totalPages;
        if (currentDocCatalogPage < 1) currentDocCatalogPage = 1;

        const startIndex = (currentDocCatalogPage - 1) * DOCS_PAGE_SIZE;
        const endIndex = Math.min(startIndex + DOCS_PAGE_SIZE, total);
        const pageItems = filteredDocCatalog.slice(startIndex, endIndex);

        if (countDisplay) {
            const sourceLabel = docSourceIsSupabase
                ? '<span style="color:#34d399; font-size:0.75rem; margin-left:0.5rem;">● Live Supabase</span>'
                : '<span style="color:#94a3b8; font-size:0.75rem; margin-left:0.5rem;">● Cache JSON</span>';
            countDisplay.innerHTML = `Affichage de <strong>${total > 0 ? startIndex + 1 : 0} à ${endIndex}</strong> sur <strong>${total}</strong> document(s) — Page ${currentDocCatalogPage}/${totalPages} ${sourceLabel}`;
        }

        if (prevBtn) prevBtn.disabled = currentDocCatalogPage <= 1;
        if (nextBtn) nextBtn.disabled = currentDocCatalogPage >= totalPages;

        if (pageItems.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align:center; padding:3rem; color:#94a3b8;">
                        <i data-lucide="search-x" style="width:32px; height:32px; margin-bottom:0.5rem; color:#64748b;"></i>
                        <div>Aucun document ne correspond à vos critères de recherche.</div>
                    </td>
                </tr>
            `;
            if (typeof lucide !== 'undefined') lucide.createIcons();
            return;
        }

        tbody.innerHTML = pageItems.map((doc, idx) => {
            const globalIndex = startIndex + idx;
            const badge = getDocCategoryBadge(doc.category);
            return `
                <tr class="doc-row-item">
                    <td style="font-weight:600; color:#f8fafc;">
                        <div style="display:flex; align-items:center; gap:0.6rem;">
                            <i data-lucide="file-text" style="width:16px; height:16px; color:var(--color-gold); flex-shrink:0;"></i>
                            <span title="${escapeHtml(doc.filename)}" style="line-height:1.35;">${escapeHtml(doc.title)}</span>
                        </div>
                    </td>
                    <td>${badge}</td>
                    <td style="text-align:center;"><span style="font-weight:700; color:var(--color-gold);">${doc.chunks}</span> <small style="color:#64748b;">chunks</small></td>
                    <td style="text-align:center;"><span style="color:#34d399; font-weight:600; font-size:0.8rem;">● Actif</span></td>
                    <td style="text-align:right;">
                        <div style="display:flex; gap:0.4rem; justify-content:flex-end; flex-wrap:wrap;">
                            <button class="btn-doc-view" onclick="openDocPreviewModal(${globalIndex})" title="Consulter">
                                <i data-lucide="eye"></i>
                            </button>
                            <button class="btn-doc-edit" onclick="openEditDocModal(${globalIndex})" title="Modifier" style="background:rgba(59,130,246,0.15); color:#60a5fa; border:1px solid rgba(59,130,246,0.3); padding:0.3rem 0.55rem; border-radius:6px; cursor:pointer; font-size:0.78rem; display:inline-flex; align-items:center; gap:0.3rem; transition:background 0.2s;">
                                <i data-lucide="pencil" style="width:13px; height:13px;"></i>
                            </button>
                            <button class="btn-doc-delete" onclick="openDeleteDocModal(${globalIndex})" title="Supprimer" style="background:rgba(239,68,68,0.12); color:#f87171; border:1px solid rgba(239,68,68,0.3); padding:0.3rem 0.55rem; border-radius:6px; cursor:pointer; font-size:0.78rem; display:inline-flex; align-items:center; gap:0.3rem; transition:background 0.2s;">
                                <i data-lucide="trash-2" style="width:13px; height:13px;"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    window.prevDocsPage = function() {
        if (currentDocCatalogPage > 1) { currentDocCatalogPage--; window.renderDocCatalog(); }
    };
    window.nextDocsPage = function() {
        const totalPages = Math.ceil(filteredDocCatalog.length / DOCS_PAGE_SIZE) || 1;
        if (currentDocCatalogPage < totalPages) { currentDocCatalogPage++; window.renderDocCatalog(); }
    };

    // ── MODAL CONSULTER ──────────────────────────────────────────────────────
    window.openDocPreviewModal = function(index) {
        const doc = filteredDocCatalog[index];
        if (!doc) return;
        const modal = document.getElementById('adminDocModal');
        if (!modal) return;
        document.getElementById('modalDocTitle').textContent = doc.title;
        document.getElementById('modalDocCategory').innerHTML = getDocCategoryBadge(doc.category);
        document.getElementById('modalDocFilename').textContent = doc.filename;
        document.getElementById('modalDocChunks').textContent = `${doc.chunks} segment(s) indexé(s)`;
        document.getElementById('modalDocPath').textContent = doc.path || `${doc.category} / ${doc.filename}`;
        document.getElementById('modalDocPreview').textContent = doc.first_page_preview
            ? doc.first_page_preview + '...'
            : 'Contenu indexé avec succès dans la base vectorielle de PROCURA.';
        modal.classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    window.closeDocPreviewModal = function(e) {
        if (e && e.target && e.target.id !== 'adminDocModal' && !e.target.closest('.btn-close-admin') && !e.target.closest('.admin-btn-secondary')) return;
        const modal = document.getElementById('adminDocModal');
        if (modal) modal.classList.add('hidden');
    };

    // ── MODAL MODIFIER ───────────────────────────────────────────────────────
    window.openEditDocModal = function(index) {
        const doc = filteredDocCatalog[index];
        if (!doc) return;
        document.getElementById('editDocId').value = doc.id || '';
        document.getElementById('editDocIndex').value = index;
        document.getElementById('editDocTitle').value = doc.title;
        // Sélectionner la bonne catégorie
        const sel = document.getElementById('editDocCategory');
        for (let i = 0; i < sel.options.length; i++) {
            if (sel.options[i].value === doc.category) { sel.selectedIndex = i; break; }
        }
        // Reset alertes
        const ok = document.getElementById('editDocSuccess');
        const err = document.getElementById('editDocError');
        if (ok) ok.classList.add('hidden');
        if (err) err.classList.add('hidden');
        // Ouvrir
        document.getElementById('adminEditDocModal').classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    window.closeEditDocModal = function(e) {
        if (e && e.target && e.target.id !== 'adminEditDocModal' && !e.target.closest('.btn-close-admin') && !e.target.closest('.admin-btn-secondary')) return;
        document.getElementById('adminEditDocModal').classList.add('hidden');
    };

    window.saveDocEdit = async function() {
        const id = document.getElementById('editDocId').value;
        const index = parseInt(document.getElementById('editDocIndex').value);
        const newTitle = document.getElementById('editDocTitle').value.trim();
        const newCategory = document.getElementById('editDocCategory').value;
        const btn = document.getElementById('btnSaveDocEdit');
        const ok = document.getElementById('editDocSuccess');
        const errEl = document.getElementById('editDocError');

        if (!newTitle) { alert('Le titre ne peut pas être vide.'); return; }

        if (btn) { btn.disabled = true; btn.innerHTML = '<i data-lucide="loader-2" class="spin"></i> Sauvegarde...'; lucide.createIcons(); }
        if (ok) ok.classList.add('hidden');
        if (errEl) errEl.classList.add('hidden');

        try {
            if (docSourceIsSupabase && id) {
                // Mise à jour dans Supabase
                const res = await sbDocFetch('PATCH', `procura_documents?id=eq.${encodeURIComponent(id)}`, {
                    title: newTitle,
                    category: newCategory
                });
                if (!res.ok) {
                    const txt = await res.text();
                    throw new Error('Supabase: ' + txt);
                }
            }
            // Mise à jour en mémoire
            filteredDocCatalog[index].title = newTitle;
            filteredDocCatalog[index].category = newCategory;
            // Mettre à jour aussi dans adminDocCatalog
            const masterDoc = adminDocCatalog.find(d => d.id === id || (d.title === filteredDocCatalog[index].title && d.filename === filteredDocCatalog[index].filename));
            if (masterDoc) { masterDoc.title = newTitle; masterDoc.category = newCategory; }

            if (ok) { ok.textContent = 'Modification enregistrée avec succès.'; ok.classList.remove('hidden'); }
            window.renderDocCatalog();
            setTimeout(() => document.getElementById('adminEditDocModal').classList.add('hidden'), 1200);
        } catch (err) {
            if (errEl) { errEl.textContent = 'Erreur : ' + err.message; errEl.classList.remove('hidden'); }
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = '<i data-lucide="save"></i> Sauvegarder'; lucide.createIcons(); }
        }
    };

    // ── MODAL SUPPRIMER ──────────────────────────────────────────────────────
    window.openDeleteDocModal = function(index) {
        const doc = filteredDocCatalog[index];
        if (!doc) return;
        document.getElementById('deleteDocId').value = doc.id || '';
        document.getElementById('deleteDocIndex').value = index;
        document.getElementById('deleteDocName').textContent = doc.title;
        const errEl = document.getElementById('deleteDocError');
        if (errEl) errEl.classList.add('hidden');
        document.getElementById('adminDeleteDocModal').classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    window.closeDeleteDocModal = function(e) {
        if (e && e.target && e.target.id !== 'adminDeleteDocModal' && !e.target.closest('.btn-close-admin') && !e.target.closest('.admin-btn-secondary')) return;
        document.getElementById('adminDeleteDocModal').classList.add('hidden');
    };

    window.confirmDeleteDoc = async function() {
        const id = document.getElementById('deleteDocId').value;
        const index = parseInt(document.getElementById('deleteDocIndex').value);
        const btn = document.getElementById('btnConfirmDelete');
        const errEl = document.getElementById('deleteDocError');

        if (btn) { btn.disabled = true; btn.innerHTML = '<i data-lucide="loader-2" class="spin"></i> Suppression...'; lucide.createIcons(); }
        if (errEl) errEl.classList.add('hidden');

        try {
            if (docSourceIsSupabase && id) {
                // Suppression douce (is_active = false) pour conserver l'historique
                const res = await sbDocFetch('PATCH', `procura_documents?id=eq.${encodeURIComponent(id)}`, {
                    is_active: false
                });
                if (!res.ok) {
                    const txt = await res.text();
                    throw new Error('Supabase: ' + txt);
                }
            }
            // Supprimer de la mémoire
            const docToRemove = filteredDocCatalog[index];
            filteredDocCatalog.splice(index, 1);
            if (adminDocCatalog) {
                const masterIdx = adminDocCatalog.findIndex(d => d.id === id || (d.title === docToRemove.title && d.filename === docToRemove.filename));
                if (masterIdx !== -1) adminDocCatalog.splice(masterIdx, 1);
            }

            // Supprimer ses chunks personnalisés et sa notice du stockage et du Worker RAG
            try {
                const currentCustomChunks = JSON.parse(safeStorage.getItem('procura_custom_chunks') || '[]');
                const remainingChunks = currentCustomChunks.filter(c => c.title !== docToRemove.title && (!docToRemove.filename || !c.path?.includes(docToRemove.filename)));
                safeStorage.setItem('procura_custom_chunks', remainingChunks);

                const currentCustomDocs = JSON.parse(safeStorage.getItem('procura_custom_documents') || '[]');
                const remainingDocs = currentCustomDocs.filter(d => d.id !== id && d.title !== docToRemove.title && d.filename !== docToRemove.filename);
                safeStorage.setItem('procura_custom_documents', remainingDocs);
            } catch (_) {}

            if (searchWorker) {
                searchWorker.postMessage({ type: 'REMOVE_DOC_CHUNKS', docTitle: docToRemove.title, filename: docToRemove.filename });
            }

            // Mettre à jour le compteur
            const countFormatted = adminDocCatalog ? adminDocCatalog.length.toLocaleString('fr-FR') : '';
            const statEl = document.getElementById('statCatalogDocs');
            if (statEl) statEl.textContent = countFormatted;
            const subCountEl = document.getElementById('docSubtitleCount');
            if (subCountEl) subCountEl.textContent = countFormatted;
            const sideDocPill = document.getElementById('sideDocCountPill');
            if (sideDocPill) sideDocPill.textContent = countFormatted;
            const opt0 = document.querySelector('#docCategoryFilter option[value=""]');
            if (opt0 && adminDocCatalog) opt0.textContent = `Tous les répertoires (${countFormatted} documents)`;
            updateTotalRAGChunkCounters(calculateTotalDocChunks(adminDocCatalog));

            document.getElementById('adminDeleteDocModal').classList.add('hidden');
            window.renderDocCatalog();
        } catch (err) {
            if (errEl) { errEl.textContent = 'Erreur : ' + err.message; errEl.classList.remove('hidden'); }
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<i data-lucide="trash-2"></i> Supprimer définitivement';
                if (typeof lucide !== 'undefined') lucide.createIcons();
            }
        }
    };

    window.renderCategoryBreakdown = function() {
        const grid = document.getElementById('categoryBreakdownGrid');
        if (!grid || !adminDocCatalog) return;

        // Calculer dynamiquement depuis adminDocCatalog
        const countByCategory = {};
        adminDocCatalog.forEach(doc => {
            const cat = doc.category || 'Autres';
            countByCategory[cat] = (countByCategory[cat] || 0) + 1;
        });
        const sorted = Object.entries(countByCategory).sort((a, b) => b[1] - a[1]);

        grid.innerHTML = sorted.map(([name, count]) => `
            <div class="cat-breakdown-card">
                <span class="cat-name">${escapeHtml(name)}</span>
                <span class="cat-count" style="font-size:0.95rem;">${count} doc${count > 1 ? 's' : ''}</span>
            </div>
        `).join('');
    };

    // ── Extraction et segmentation automatique de texte pour le RAG ──
    async function extractDocumentText(file) {
        const ext = file.name.split('.').pop().toLowerCase();
        
        if (ext === 'pdf') {
            if (!window.pdfjsLib) {
                throw new Error("Moteur PDF.js en cours de chargement, veuillez patienter quelques secondes puis réessayer.");
            }
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
            const arrayBuffer = await file.arrayBuffer();
            const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
            let fullText = '';
            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const textContent = await page.getTextContent();
                const pageStr = textContent.items.map(item => item.str).join(' ');
                if (pageStr.trim()) {
                    fullText += `\n[Page ${i}]\n` + pageStr + '\n';
                }
            }
            return fullText.trim();
        } else if (ext === 'docx' || ext === 'doc') {
            if (!window.mammoth) {
                throw new Error("Moteur Word DOCX en cours de chargement, veuillez patienter quelques secondes puis réessayer.");
            }
            const arrayBuffer = await file.arrayBuffer();
            const result = await mammoth.extractRawText({ arrayBuffer });
            return result.value.trim();
        } else {
            // Text, MD, RTF, JSON
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result || '');
                reader.onerror = reject;
                reader.readAsText(file);
            });
        }
    }

    // ── Segmentation sémantique fine pour le RAG (Articles, Décrets, Sections, Paragraphes) ──
    function chunkDocumentText(text, docTitle, category, docPath) {
        const chunks = [];
        const cleanText = (text || '').replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
        if (!cleanText || cleanText.length < 30) {
            return [{
                id: 'chunk_custom_' + Date.now() + '_0',
                title: docTitle,
                category: category,
                content: cleanText || docTitle,
                path: docPath || docTitle
            }];
        }

        // 1. Découpage sémantique juridique : recherche de frontières structurelles (Article, Chapitre, Titre, Section, Décret, Sous-titres)
        const structuralRegex = /(?:\n\s*|^)(?=(?:Article\s+\d+|Art\.\s*\d+|CHAPITRE\s+[IVXLCDM\d]+|TITRE\s+[IVXLCDM\d]+|SECTION\s+[IVXLCDM\d]+|DÉCRET\s+N°|DECRET\s+N°|ARRÊTÉ\s+N°|ARRETE\s+N°|CLAUSE\s+\d+|SECTION\s+\d+))/gi;

        let rawSections = cleanText.split(structuralRegex);
        // Si aucune coupure juridique explicite n'a été trouvée ou texte court, découpage par double saut de ligne
        if (rawSections.length <= 1) {
            rawSections = cleanText.split(/\n\s*\n+/);
        }

        const TARGET_CHUNK_SIZE = 1200;
        const MIN_CHUNK_SIZE = 180;
        let currentChunkText = '';
        let currentSectionTitle = docTitle;
        let chunkIndex = 0;

        for (let i = 0; i < rawSections.length; i++) {
            const section = rawSections[i].trim();
            if (!section) continue;

            // Détecter si la section commence par un titre d'article ou de section
            const titleMatch = section.match(/^(Article\s+\d+|Art\.\s*\d+|CHAPITRE\s+[IVXLCDM\d]+[^:\n]*|TITRE\s+[IVXLCDM\d]+[^:\n]*|SECTION\s+[IVXLCDM\d]+[^:\n]*|DÉCRET\s+N°[^:\n]*|DECRET\s+N°[^:\n]*)/i);
            if (titleMatch) {
                currentSectionTitle = `${docTitle} > ${titleMatch[1].trim()}`;
            }

            // Si la section seule dépasse la taille cible, on la segmente proprement par phrases
            if (section.length > TARGET_CHUNK_SIZE) {
                if (currentChunkText.trim().length >= MIN_CHUNK_SIZE) {
                    chunks.push({
                        id: `chunk_custom_${Date.now()}_${chunkIndex++}`,
                        title: currentSectionTitle,
                        category: category,
                        content: currentChunkText.trim(),
                        path: docPath || docTitle
                    });
                    currentChunkText = '';
                }

                // Découpe par phrases ou retours à la ligne
                const sentenceMatches = section.split(/(?<=[.!?])\s+(?=[A-Z0-9À-ÖØ-ß])/);
                let sentenceChunk = '';
                for (let s = 0; s < sentenceMatches.length; s++) {
                    const sentence = sentenceMatches[s].trim();
                    if (!sentence) continue;
                    if ((sentenceChunk + ' ' + sentence).length > TARGET_CHUNK_SIZE && sentenceChunk.length >= MIN_CHUNK_SIZE) {
                        chunks.push({
                            id: `chunk_custom_${Date.now()}_${chunkIndex++}`,
                            title: currentSectionTitle,
                            category: category,
                            content: sentenceChunk.trim(),
                            path: docPath || docTitle
                        });
                        // Recouvrement léger pour continuité
                        const lastFewWords = sentenceChunk.split(' ').slice(-15).join(' ');
                        sentenceChunk = lastFewWords + ' ' + sentence;
                    } else {
                        sentenceChunk = sentenceChunk ? (sentenceChunk + ' ' + sentence) : sentence;
                    }
                }
                if (sentenceChunk.trim().length > 30) {
                    chunks.push({
                        id: `chunk_custom_${Date.now()}_${chunkIndex++}`,
                        title: currentSectionTitle,
                        category: category,
                        content: sentenceChunk.trim(),
                        path: docPath || docTitle
                    });
                }
            } else {
                // Assembler avec le chunk en cours jusqu'à atteindre TARGET_CHUNK_SIZE
                if ((currentChunkText + '\n\n' + section).length > TARGET_CHUNK_SIZE && currentChunkText.length >= MIN_CHUNK_SIZE) {
                    chunks.push({
                        id: `chunk_custom_${Date.now()}_${chunkIndex++}`,
                        title: currentSectionTitle,
                        category: category,
                        content: currentChunkText.trim(),
                        path: docPath || docTitle
                    });
                    currentChunkText = section;
                } else {
                    currentChunkText = currentChunkText ? (currentChunkText + '\n\n' + section) : section;
                }
            }
        }

        if (currentChunkText.trim().length > 30) {
            chunks.push({
                id: `chunk_custom_${Date.now()}_${chunkIndex++}`,
                title: currentSectionTitle,
                category: category,
                content: currentChunkText.trim(),
                path: docPath || docTitle
            });
        }

        return chunks.length > 0 ? chunks : [{
            id: 'chunk_custom_' + Date.now() + '_0',
            title: docTitle,
            category: category,
            content: cleanText.slice(0, TARGET_CHUNK_SIZE),
            path: docPath || docTitle
        }];
    }

    // ── UPLOAD RÉEL VERS SUPABASE & SEGMENTATION RAG EN DIRECT ────────────────
    window.handleAdminFileSelected = function(e) {
        const file = e.target.files[0];
        if (!file) return;
        selectedAdminFile = file;
        const nameDisplay = document.getElementById('fileNameDisplay');
        const previewBox = document.getElementById('filePreviewBox');
        const dropzoneContent = document.getElementById('dropzoneContent');
        const docTitleInput = document.getElementById('docTitleInput');
        if (nameDisplay) nameDisplay.textContent = file.name + ` (${(file.size / 1024 / 1024).toFixed(2)} Mo)`;
        if (docTitleInput && !docTitleInput.value) docTitleInput.value = file.name.replace(/\.[^/.]+$/, '');
        if (previewBox) previewBox.classList.remove('hidden');
        if (dropzoneContent) dropzoneContent.classList.add('hidden');
    };

    window.clearSelectedAdminFile = function(e) {
        if (e) e.stopPropagation();
        selectedAdminFile = null;
        const fileInput = document.getElementById('adminFileInput');
        if (fileInput) fileInput.value = '';
        const previewBox = document.getElementById('filePreviewBox');
        const dropzoneContent = document.getElementById('dropzoneContent');
        if (previewBox) previewBox.classList.add('hidden');
        if (dropzoneContent) dropzoneContent.classList.remove('hidden');
    };

    // Support natif Drag & Drop sur la zone admin
    const adminDropzoneEl = document.getElementById('adminDropzone');
    if (adminDropzoneEl) {
        ['dragenter', 'dragover'].forEach(eventName => {
            adminDropzoneEl.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                adminDropzoneEl.style.borderColor = 'var(--color-gold, #d4af37)';
                adminDropzoneEl.style.background = 'rgba(212, 175, 55, 0.12)';
            }, false);
        });
        ['dragleave', 'drop'].forEach(eventName => {
            adminDropzoneEl.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                adminDropzoneEl.style.borderColor = '';
                adminDropzoneEl.style.background = '';
            }, false);
        });
        adminDropzoneEl.addEventListener('drop', (e) => {
            const dt = e.dataTransfer;
            if (dt && dt.files && dt.files.length > 0) {
                window.handleAdminFileSelected({ target: { files: dt.files } });
            }
        }, false);
    }

    window.processAdminDocUpload = async function() {
        const category = document.getElementById('docCategorySelect').value;
        const title = document.getElementById('docTitleInput').value.trim();

        if (!title) { alert('Veuillez saisir un titre officiel pour le document.'); return; }
        if (!selectedAdminFile) { alert('Veuillez sélectionner un fichier PDF, DOCX ou texte.'); return; }

        const btn = document.getElementById('btnUploadDoc');
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = `<i data-lucide="loader-2" class="spin"></i> Extraction & Segmentation RAG en cours...`;
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }

        const alertEl = document.getElementById('docUploadSuccess');

        try {
            // 1. Extraire le texte du document dans le navigateur
            let extractedText = '';
            try {
                extractedText = await extractDocumentText(selectedAdminFile);
            } catch (extErr) {
                console.warn('[Upload] Erreur extraction texte:', extErr);
                extractedText = `Document: ${title}\nCatégorie: ${category}\nFichier: ${selectedAdminFile.name}`;
            }

            // 2. Découpage automatique en chunks RAG
            const generatedChunks = chunkDocumentText(
                extractedText,
                title,
                category,
                `Uploads Admin / ${category} / ${selectedAdminFile.name}`
            );

            console.log(`[Upload] ✅ Document "${title}" découpé avec succès en ${generatedChunks.length} chunks RAG.`);

            // 3. Sauvegarder les fragments et les injecter dans le moteur de recherche
            try {
                const currentCustomChunks = JSON.parse(safeStorage.getItem('procura_custom_chunks') || '[]');
                currentCustomChunks.push(...generatedChunks);
                safeStorage.setItem('procura_custom_chunks', currentCustomChunks);
            } catch (stErr) {
                console.warn('[Upload] Erreur safeStorage custom chunks:', stErr);
            }

            if (searchWorker) {
                searchWorker.postMessage({ type: 'ADD_CHUNKS', chunks: generatedChunks });
            }

            let storageUrl = '';
            // 4. Upload du fichier dans Supabase Storage (bucket procura-docs)
            if (docSourceIsSupabase) {
                const filePath = `uploads/${Date.now()}_${selectedAdminFile.name.replace(/\s+/g, '_')}`;
                const uploadRes = await fetch(`${PROCURA_SUPABASE_URL}/storage/v1/object/procura-docs/${filePath}`, {
                    method: 'POST',
                    headers: {
                        'apikey': PROCURA_ANON_KEY,
                        'Authorization': 'Bearer ' + PROCURA_ANON_KEY,
                        'Content-Type': selectedAdminFile.type || 'application/octet-stream'
                    },
                    body: selectedAdminFile
                });
                if (uploadRes.ok) {
                    storageUrl = `${PROCURA_SUPABASE_URL}/storage/v1/object/public/procura-docs/${filePath}`;
                } else {
                    console.warn('[Upload] Storage upload failed (bucket peut-être inexistant), on continue sans URL.');
                }
            }

            // 5. Créer l'entrée dans la table procura_documents avec le nombre réel de chunks
            const previewSnippet = (extractedText.slice(0, 350).trim()) || `Document "${title}" ajouté par l'administrateur le ${new Date().toLocaleDateString('fr-FR')}.`;
            const newDoc = {
                title,
                filename: selectedAdminFile.name,
                category,
                path: `Uploads Admin / ${category} / ${selectedAdminFile.name}`,
                chunks: generatedChunks.length,
                storage_url: storageUrl,
                first_page_preview: previewSnippet
            };

            let insertedId = null;
            if (docSourceIsSupabase) {
                const insertRes = await sbDocFetch('POST', 'procura_documents', [newDoc]);
                if (insertRes.ok) {
                    const inserted = await insertRes.json();
                    if (inserted && inserted[0]) insertedId = inserted[0].id;
                } else {
                    console.warn('[Upload] Insert Supabase échoué:', await insertRes.text());
                }
            }

            // 6. Ajouter en tête du catalogue en mémoire et persister localement
            const memDoc = { ...newDoc, id: insertedId || ('local_' + Date.now()) };
            if (adminDocCatalog) adminDocCatalog.unshift(memDoc);

            try {
                const currentCustomDocs = JSON.parse(safeStorage.getItem('procura_custom_documents') || '[]');
                const filteredDocs = currentCustomDocs.filter(d => d.title !== title && d.filename !== selectedAdminFile.name);
                filteredDocs.unshift(memDoc);
                safeStorage.setItem('procura_custom_documents', filteredDocs);
            } catch (cdErr) {
                console.warn('[Upload] Erreur safeStorage custom documents:', cdErr);
            }

            populateDocCategoryFilter();

            // 7. Feedback UI clair à l'administrateur
            if (alertEl) {
                alertEl.textContent = `✅ Document "${title}" enregistré et segmenté avec succès en ${generatedChunks.length} fragments RAG prêts pour la recherche !`;
                alertEl.classList.remove('hidden');
                alertEl.style = '';
                setTimeout(() => alertEl.classList.add('hidden'), 7000);
            }

            // 8. Mettre à jour compteurs de documents et répertoires
            const countFormatted = adminDocCatalog ? adminDocCatalog.length.toLocaleString('fr-FR') : '';
            const statEl = document.getElementById('statCatalogDocs');
            if (statEl) statEl.textContent = countFormatted;
            const subCountEl = document.getElementById('docSubtitleCount');
            if (subCountEl) subCountEl.textContent = countFormatted;
            const sideDocPill = document.getElementById('sideDocCountPill');
            if (sideDocPill) sideDocPill.textContent = countFormatted;
            const opt0 = document.querySelector('#docCategoryFilter option[value=""]');
            if (opt0 && adminDocCatalog) opt0.textContent = `Tous les répertoires (${countFormatted} documents)`;
            updateTotalRAGChunkCounters(calculateTotalDocChunks(adminDocCatalog));

            clearSelectedAdminFile();
            document.getElementById('docTitleInput').value = '';
            window.filterDocCatalog();
            window.renderCategoryBreakdown();

        } catch (err) {
            if (alertEl) {
                alertEl.textContent = `Erreur lors de l'upload : ${err.message}`;
                alertEl.classList.remove('hidden');
                alertEl.style.background = 'rgba(239,68,68,0.12)';
                alertEl.style.color = '#f87171';
                alertEl.style.borderColor = '#f87171';
                setTimeout(() => { alertEl.classList.add('hidden'); alertEl.style = ''; }, 8000);
            }
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = `<i data-lucide="check-circle"></i> Enregistrer et Indexer le Document`;
                if (typeof lucide !== 'undefined') lucide.createIcons();
            }
        }
    };

    // ── GESTION DES UTILISATEURS & ABONNEMENTS (ADMIN) ────────────────────────

    const PLAN_LABELS_ADMIN = {
        'free':       'GRATUIT (Découverte)',
        'daily':      'JOURNALIER (600 FCFA)',
        'journalier': 'JOURNALIER (600 FCFA)',
        'weekly':     'HEBDOMADAIRE (1 800 FCFA)',
        'hebdo':      'HEBDOMADAIRE (1 800 FCFA)',
        'monthly':    'MENSUEL (~9 000 FCFA)',
        'mensuel':    'MENSUEL (~9 000 FCFA)',
        'annual':     'ANNUEL (100 000 FCFA)',
        'annuel':     'ANNUEL (100 000 FCFA)',
        'admin':      'ADMINISTRATEUR (Illimité)'
    };

    function planBadgeClass(plan) {
        const p = (plan || 'free').toLowerCase();
        if (p === 'admin' || p === 'annual' || p === 'annuel') return 'gold';
        if (p === 'monthly' || p === 'mensuel') return 'blue';
        return 'green';
    }

    window.loadAndRenderAdminUsers = async function() {
        // Réinitialiser les filtres pour tout afficher
        const searchInput = document.getElementById('userSearchInput');
        const planFilter = document.getElementById('userPlanFilter');
        if (searchInput) searchInput.value = '';
        if (planFilter) planFilter.value = '';

        const tbody = document.getElementById('usersTbody');
        if (tbody) tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:2rem; color:#94a3b8;">Chargement des utilisateurs...</td></tr>`;

        adminUsersList = [];

        // ── 1. Charger depuis Supabase profiles ──
        if (supabase) {
            try {
                const { data: profiles, error } = await supabase
                    .from('profiles')
                    .select('*')
                    .order('created_at', { ascending: false });

                if (profiles && profiles.length > 0) {
                    profiles.forEach(p => {
                        const email = p.email || '';
                        if (!email) return;
                        const planKey = (p.plan || 'free').toLowerCase();
                        adminUsersList.push({
                            id: p.id,
                            name: p.full_name || email.split('@')[0],
                            email: email,
                            org: p.organization || (p.profile_type === 'agent' ? 'Agent Public' : 'Opérateur Économique'),
                            country: p.country || '—',
                            plan: planKey,
                            planLabel: PLAN_LABELS_ADMIN[planKey] || planKey.toUpperCase(),
                            questions: p.questions_asked || 0,
                            status: 'Actif',
                            joined: p.created_at ? new Date(p.created_at).toLocaleDateString('fr-FR') : '—',
                            avatar: email.substring(0, 2).toUpperCase(),
                            badgeClass: planBadgeClass(planKey)
                        });
                    });
                }
            } catch (err) {
                console.warn('[Admin Users] Erreur Supabase profiles:', err);
            }
        }

        // ── 2. S'assurer que l'admin connecté est dans la liste ──
        if (currentUser && currentUser.email) {
            const adminEmail = currentUser.email.toLowerCase().trim();
            const exists = adminUsersList.some(u => u.email.toLowerCase().trim() === adminEmail);
            if (!exists) {
                const planKey = 'admin';
                adminUsersList.unshift({
                    id: currentUser.id,
                    name: (currentUser.user_metadata && currentUser.user_metadata.full_name) || adminEmail.split('@')[0],
                    email: currentUser.email,
                    org: (currentUser.user_metadata && currentUser.user_metadata.organization) || 'Bass Consulting',
                    country: (currentUser.user_metadata && currentUser.user_metadata.country) || 'Bénin',
                    plan: planKey,
                    planLabel: PLAN_LABELS_ADMIN[planKey],
                    questions: 0,
                    status: 'Actif',
                    joined: currentUser.created_at ? new Date(currentUser.created_at).toLocaleDateString('fr-FR') : '—',
                    avatar: adminEmail.substring(0, 2).toUpperCase(),
                    badgeClass: 'gold'
                });
            }
        }

        window.filterAdminUsers();
    };

    window.filterAdminUsers = function() {
        const query = (document.getElementById('userSearchInput')?.value || '').toLowerCase().trim();
        const planFilter = (document.getElementById('userPlanFilter')?.value || '').toLowerCase().trim();

        filteredAdminUsers = adminUsersList.filter(u => {
            const textMatch = !query || 
                u.name.toLowerCase().includes(query) || 
                u.email.toLowerCase().includes(query) || 
                u.org.toLowerCase().includes(query) || 
                u.country.toLowerCase().includes(query);
            
            const planMatch = !planFilter || u.plan.toLowerCase().includes(planFilter);
            return textMatch && planMatch;
        });

        window.renderAdminUsers();
    };

    window.renderAdminUsers = function() {
        const tbody = document.getElementById('usersTbody');
        const countDisplay = document.getElementById('usersCountDisplay');
        const statTotal = document.getElementById('statTotalUsers');
        const statActive = document.getElementById('statActiveSubs');
        const statPremium = document.getElementById('statPremiumSubs');

        if (statTotal) statTotal.textContent = adminUsersList.length;
        const activeCount = adminUsersList.filter(u => u.plan !== 'free').length;
        if (statActive) statActive.textContent = activeCount;
        const premiumCount = adminUsersList.filter(u => u.plan === 'annuel' || u.plan === 'mensuel' || u.plan === 'admin').length;
        if (statPremium) statPremium.textContent = premiumCount;

        if (!tbody) return;

        if (countDisplay) {
            countDisplay.innerHTML = `Affichage de <strong>${filteredAdminUsers.length}</strong> compte(s) professionnel(s) sur <strong>${adminUsersList.length}</strong> enregistrés`;
        }

        if (filteredAdminUsers.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align:center; padding:3rem; color:#94a3b8;">
                        <i data-lucide="user-x" style="width:32px; height:32px; margin-bottom:0.5rem; color:#64748b;"></i>
                        <div>Aucun utilisateur ne correspond à ce filtre.</div>
                    </td>
                </tr>
            `;
            if (typeof lucide !== 'undefined') lucide.createIcons();
            return;
        }

        tbody.innerHTML = filteredAdminUsers.map((user, idx) => {
            const badgeClass = user.plan === 'admin' ? 'gold' : (user.plan === 'annuel' ? 'gold' : (user.plan === 'mensuel' ? 'blue' : (user.plan === 'hebdo' || user.plan === 'journalier' ? 'green' : 'blue')));
            const isAdmin = user.plan === 'admin' || (user.email && user.email.toLowerCase() === 'support@bassentreprises.com');
            return `
                <tr class="doc-row-item" id="user-row-${idx}">
                    <td>
                        <div style="display:flex; align-items:center; gap:0.75rem;">
                            <div style="width:32px; height:32px; border-radius:50%; background:linear-gradient(135deg, #0B1E40, #1e293b); border:1px solid rgba(212,175,55,0.3); display:flex; align-items:center; justify-content:center; font-size:0.75rem; font-weight:700; color:var(--color-gold); flex-shrink:0;">
                                ${escapeHtml(user.avatar || 'PR')}
                            </div>
                            <div>
                                <strong style="color:#f8fafc; font-size:0.9rem;">${escapeHtml(user.name)}</strong>
                                <div style="font-size:0.75rem; color:#64748b;">Inscrit le ${escapeHtml(user.joined)}</div>
                            </div>
                        </div>
                    </td>
                    <td><span style="font-family:monospace; font-size:0.85rem; color:#93c5fd;">${escapeHtml(user.email)}</span></td>
                    <td>
                        <div style="font-size:0.85rem; color:#cbd5e1; font-weight:500;">${escapeHtml(user.org)}</div>
                        <small style="color:#64748b;"><i data-lucide="map-pin" style="width:12px; height:12px; vertical-align:middle;"></i> ${escapeHtml(user.country)}</small>
                    </td>
                    <td><span class="admin-badge ${badgeClass}">${escapeHtml(user.planLabel)}</span></td>
                    <td style="text-align:center;">
                        ${isAdmin
                            ? `<span class="admin-status active">● Actif</span>`
                            : `<button onclick="confirmDeleteUser('${escapeHtml(user.id)}', '${escapeHtml(user.email)}', ${idx})"
                                title="Supprimer ce compte"
                                style="background:rgba(239,68,68,0.12); color:#f87171; border:1px solid rgba(239,68,68,0.3); padding:0.3rem 0.6rem; border-radius:6px; cursor:pointer; font-size:0.78rem; display:inline-flex; align-items:center; gap:0.3rem;">
                                <i data-lucide="trash-2" style="width:13px; height:13px;"></i> Supprimer
                              </button>`
                        }
                    </td>
                </tr>
            `;
        }).join('');

        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    // ── SUPPRESSION D'UN UTILISATEUR ─────────────────────────────────────────
    window.confirmDeleteUser = function(userId, email, idx) {
        if (!confirm(`Supprimer définitivement le compte :\n${email}\n\nCette action est irréversible.`)) return;
        window.deleteAdminUser(userId, email, idx);
    };

    window.deleteAdminUser = async function(userId, email, idx) {
        try {
            // 1. Supprimer le profil de la table profiles
            if (supabase && userId && !userId.startsWith('local_')) {
                const { error } = await supabase
                    .from('profiles')
                    .delete()
                    .eq('id', userId);
                if (error) throw new Error(error.message);
            }

            // 2. Retirer de la liste en mémoire
            const globalIdx = adminUsersList.findIndex(u => u.email === email);
            if (globalIdx !== -1) adminUsersList.splice(globalIdx, 1);
            const filtIdx = filteredAdminUsers.findIndex(u => u.email === email);
            if (filtIdx !== -1) filteredAdminUsers.splice(filtIdx, 1);

            // 3. Supprimer visuellement la ligne
            const row = document.getElementById('user-row-' + idx);
            if (row) {
                row.style.transition = 'opacity 0.3s';
                row.style.opacity = '0';
                setTimeout(() => { window.renderAdminUsers(); }, 350);
            } else {
                window.renderAdminUsers();
            }

            // 4. Feedback
            const countDisplay = document.getElementById('usersCountDisplay');
            if (countDisplay) countDisplay.innerHTML = `<span style="color:#34d399;">✓ Compte "${email}" supprimé.</span>`;
            setTimeout(() => window.filterAdminUsers(), 2000);

        } catch (err) {
            alert('Erreur lors de la suppression : ' + err.message);
        }
    };

    // ── GESTION DES SITES WEB & SOURCES OFFICIELLES ──────────────────────────

    window.loadAndRenderWebsites = async function() {
        const tbody = document.getElementById('websitesTbody');
        const countDisplay = document.getElementById('websitesCountDisplay');
        if (countDisplay) countDisplay.textContent = 'Chargement des sites web officiels...';

        try {
            // 1. Charger depuis le stockage local personnalisé s'il existe
            const localWebsites = safeStorage.getItem('procura_custom_websites');
            let parsed = null;
            if (localWebsites && localWebsites !== 'undefined' && localWebsites !== 'null') {
                try {
                    parsed = JSON.parse(localWebsites);
                } catch (pe) {
                    console.warn('[Websites] Données locales corrompues, purge du cache:', pe);
                    safeStorage.removeItem('procura_custom_websites');
                    parsed = null;
                }
            }

            if (Array.isArray(parsed) && parsed.length > 0) {
                adminWebsitesList = parsed;
            } else {
                // 2. Fallback JSON officiel
                const res = await fetch('official_websites.json?v=20260905_v49');
                if (res.ok) {
                    adminWebsitesList = await res.json();
                    safeStorage.setItem('procura_custom_websites', adminWebsitesList);
                } else {
                    adminWebsitesList = [];
                }
            }
        } catch (err) {
            console.error('[Websites] Erreur chargement:', err);
            try {
                const res = await fetch('official_websites.json?v=20260905_v49');
                if (res.ok) {
                    adminWebsitesList = await res.json();
                }
            } catch (_) {
                adminWebsitesList = [];
            }
        }

        populateWebsiteCountryFilter();
        window.filterWebsites();
    };

    function populateWebsiteCountryFilter() {
        const filter = document.getElementById('websiteCountryFilter');
        if (!filter) return;
        const currentVal = filter.value;
        const countries = Array.from(new Set(adminWebsitesList.map(s => s.country).filter(Boolean))).sort();
        filter.innerHTML = '<option value="">Tous les pays / zones</option>' +
            countries.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        if (currentVal) filter.value = currentVal;
    }

    window.filterWebsites = function() {
        const search = (document.getElementById('websiteSearchInput')?.value || '').toLowerCase().trim();
        const catFilter = (document.getElementById('websiteCategoryFilter')?.value || '').toLowerCase().trim();
        const countryFilter = (document.getElementById('websiteCountryFilter')?.value || '').toLowerCase().trim();

        filteredWebsitesList = adminWebsitesList.filter(s => {
            const matchSearch = !search ||
                (s.name && s.name.toLowerCase().includes(search)) ||
                (s.url && s.url.toLowerCase().includes(search)) ||
                (s.country && s.country.toLowerCase().includes(search)) ||
                (s.description && s.description.toLowerCase().includes(search));

            const matchCat = !catFilter || (s.category && s.category.toLowerCase() === catFilter);
            const matchCountry = !countryFilter || (s.country && s.country.toLowerCase() === countryFilter);

            return matchSearch && matchCat && matchCountry;
        });

        window.renderWebsites();
    };

    window.renderWebsites = function() {
        const tbody = document.getElementById('websitesTbody');
        const countDisplay = document.getElementById('websitesCountDisplay');
        const statTotal = document.getElementById('statTotalWebsites');
        const statRegulators = document.getElementById('statRegulatorsCount');
        const statDonors = document.getElementById('statDonorsCount');
        const statGov = document.getElementById('statGovCount');

        // Mettre à jour les compteurs statistiques
        if (statTotal) statTotal.textContent = adminWebsitesList.length;
        if (statRegulators) {
            statRegulators.textContent = adminWebsitesList.filter(s =>
                s.category && (s.category.includes('Régulation') || s.category.includes('ARMP') || s.category.includes('ARCOP'))
            ).length;
        }
        if (statDonors) {
            statDonors.textContent = adminWebsitesList.filter(s =>
                s.category && (s.category.includes('Bailleur') || s.category.includes('IFI'))
            ).length;
        }
        if (statGov) {
            statGov.textContent = adminWebsitesList.filter(s =>
                s.category && (s.category.includes('Gouvernement') || s.category.includes('Portail'))
            ).length;
        }

        if (!tbody) return;

        if (countDisplay) {
            countDisplay.innerHTML = `Affichage de <strong>${filteredWebsitesList.length}</strong> site(s) sur <strong>${adminWebsitesList.length}</strong> référencés dans PROCURA`;
        }

        if (filteredWebsitesList.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align:center; padding:3rem; color:#94a3b8;">
                        <i data-lucide="globe" style="width:32px; height:32px; margin-bottom:0.5rem; color:#64748b;"></i>
                        <div>Aucun site web officiel ne correspond à cette recherche.</div>
                    </td>
                </tr>
            `;
            if (typeof lucide !== 'undefined') lucide.createIcons();
            return;
        }

        tbody.innerHTML = filteredWebsitesList.map((site) => {
            const isRegulator = site.category && (site.category.includes('Régulation') || site.category.includes('ARMP') || site.category.includes('ARCOP'));
            const isDonor = site.category && (site.category.includes('Bailleur') || site.category.includes('IFI'));
            const badgeClass = isRegulator ? 'blue' : (isDonor ? 'green' : 'gold');

            return `
                <tr class="doc-row-item">
                    <td>
                        <div style="font-weight:600; color:#f8fafc; font-size:0.9rem;">
                            <i data-lucide="globe" style="width:14px; height:14px; color:var(--color-gold); vertical-align:middle; margin-right:4px;"></i>
                            ${escapeHtml(site.name)}
                        </div>
                        ${site.description ? `<div style="font-size:0.78rem; color:#94a3b8; margin-top:2px; max-width:340px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(site.description)}</div>` : ''}
                    </td>
                    <td>
                        <span style="display:inline-flex; align-items:center; gap:4px; font-size:0.85rem; color:#cbd5e1;">
                            <i data-lucide="map-pin" style="width:12px; height:12px; color:#64748b;"></i>
                            ${escapeHtml(site.country || 'International')}
                        </span>
                    </td>
                    <td>
                        <span class="admin-badge ${badgeClass}" style="font-size:0.75rem;">
                            ${escapeHtml(site.category || 'Source Officielle')}
                        </span>
                    </td>
                    <td>
                        <a href="${escapeHtml(site.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--color-gold); font-size:0.85rem; font-family:monospace; text-decoration:none; display:inline-flex; align-items:center; gap:4px; max-width:220px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                            ${escapeHtml(site.url.replace(/^https?:\/\//, ''))}
                            <i data-lucide="external-link" style="width:12px; height:12px; flex-shrink:0;"></i>
                        </a>
                    </td>
                    <td style="text-align:center;">
                        <div style="display:inline-flex; gap:6px;">
                            <button onclick="openEditWebsiteModal('${escapeHtml(site.id)}')" title="Modifier ce site" class="btn-action edit" style="padding:4px 8px; border-radius:6px; background:rgba(212,175,55,0.12); color:var(--color-gold); border:1px solid rgba(212,175,55,0.25); cursor:pointer;">
                                <i data-lucide="edit-3" style="width:13px; height:13px;"></i>
                            </button>
                            <button onclick="openDeleteWebsiteModal('${escapeHtml(site.id)}')" title="Supprimer ce site" class="btn-action delete" style="padding:4px 8px; border-radius:6px; background:rgba(239,68,68,0.12); color:#f87171; border:1px solid rgba(239,68,68,0.25); cursor:pointer;">
                                <i data-lucide="trash-2" style="width:13px; height:13px;"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    // ── MODALE AJOUT / MODIFICATION SITE WEB ─────────────────────────────────
    window.openAddWebsiteModal = function() {
        document.getElementById('websiteModalTitle').innerHTML = `<i data-lucide="plus-circle"></i> Ajouter un Site Web Officiel`;
        document.getElementById('editWebsiteId').value = '';
        document.getElementById('websiteNameInput').value = '';
        document.getElementById('websiteCategoryInput').value = 'Autorité de Régulation (ARMP / ARCOP)';
        document.getElementById('websiteCountryInput').value = '';
        document.getElementById('websiteUrlInput').value = 'https://';
        document.getElementById('websiteDescriptionInput').value = '';
        document.getElementById('websiteModalSuccess').classList.add('hidden');
        document.getElementById('websiteModalError').classList.add('hidden');
        document.getElementById('adminWebsiteModal').classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    window.openEditWebsiteModal = function(id) {
        const site = adminWebsitesList.find(s => s.id === id);
        if (!site) return;

        document.getElementById('websiteModalTitle').innerHTML = `<i data-lucide="edit-3"></i> Modifier le Site Web Officiel`;
        document.getElementById('editWebsiteId').value = site.id;
        document.getElementById('websiteNameInput').value = site.name || '';
        document.getElementById('websiteCategoryInput').value = site.category || 'Autorité de Régulation (ARMP / ARCOP)';
        document.getElementById('websiteCountryInput').value = site.country || '';
        document.getElementById('websiteUrlInput').value = site.url || 'https://';
        document.getElementById('websiteDescriptionInput').value = site.description || '';
        document.getElementById('websiteModalSuccess').classList.add('hidden');
        document.getElementById('websiteModalError').classList.add('hidden');
        document.getElementById('adminWebsiteModal').classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    window.closeWebsiteModal = function(e) {
        if (e && e.target && e.target !== document.getElementById('adminWebsiteModal')) return;
        document.getElementById('adminWebsiteModal').classList.add('hidden');
    };

    window.saveWebsiteModal = function() {
        const id = document.getElementById('editWebsiteId').value;
        const name = document.getElementById('websiteNameInput').value.trim();
        const category = document.getElementById('websiteCategoryInput').value;
        const country = document.getElementById('websiteCountryInput').value.trim() || 'International';
        let url = document.getElementById('websiteUrlInput').value.trim();
        const description = document.getElementById('websiteDescriptionInput').value.trim();
        const errEl = document.getElementById('websiteModalError');
        const succEl = document.getElementById('websiteModalSuccess');

        if (!name) {
            errEl.textContent = "Veuillez saisir le nom de l'institution.";
            errEl.classList.remove('hidden');
            return;
        }
        if (!url || url === 'https://') {
            errEl.textContent = "Veuillez renseigner une URL valide.";
            errEl.classList.remove('hidden');
            return;
        }

        if (!url.startsWith('http://') && !url.startsWith('https://')) {
            url = 'https://' + url;
        }

        if (id) {
            // Modification
            const idx = adminWebsitesList.findIndex(s => s.id === id);
            if (idx !== -1) {
                adminWebsitesList[idx] = { ...adminWebsitesList[idx], name, category, country, url, description };
            }
        } else {
            // Ajout
            const newSite = {
                id: 'site_' + Date.now(),
                name,
                category,
                country,
                url,
                description
            };
            adminWebsitesList.unshift(newSite);
        }

        safeStorage.setItem('procura_custom_websites', adminWebsitesList);
        populateWebsiteCountryFilter();
        window.filterWebsites();

        succEl.textContent = "Site enregistré avec succès !";
        succEl.classList.remove('hidden');
        setTimeout(() => {
            document.getElementById('adminWebsiteModal').classList.add('hidden');
            succEl.classList.add('hidden');
        }, 800);
    };

    // ── MODALE SUPPRESSION SITE WEB ──────────────────────────────────────────
    window.openDeleteWebsiteModal = function(id) {
        const site = adminWebsitesList.find(s => s.id === id);
        if (!site) return;
        document.getElementById('deleteWebsiteId').value = site.id;
        document.getElementById('deleteWebsiteName').textContent = `"${site.name}" (${site.url})`;
        document.getElementById('deleteWebsiteError').classList.add('hidden');
        document.getElementById('adminDeleteWebsiteModal').classList.remove('hidden');
    };

    window.closeDeleteWebsiteModal = function(e) {
        if (e && e.target && e.target !== document.getElementById('adminDeleteWebsiteModal')) return;
        document.getElementById('adminDeleteWebsiteModal').classList.add('hidden');
    };

    window.confirmDeleteWebsite = function() {
        const id = document.getElementById('deleteWebsiteId').value;
        if (!id) return;

        adminWebsitesList = adminWebsitesList.filter(s => s.id !== id);
        safeStorage.setItem('procura_custom_websites', adminWebsitesList);
        populateWebsiteCountryFilter();
        window.filterWebsites();

        document.getElementById('adminDeleteWebsiteModal').classList.add('hidden');
    };

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;')
            .replace(/`/g, '&#96;');
    }

});
