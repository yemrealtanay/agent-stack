# agent-stack

Kişisel AI asistan sistemi. Claude Desktop günlük işleri planlar, Jira/Slack/email yönetir; N8N arka planda çalışarak onay kuyruğunu doldurur.

## Mimari

```
[Claude Desktop]  ←MCP SSE→  [agent-api :8787]  ←→  [SQLite DB]
                                      ↑
                               [N8N :5678]  (24/7 otomasyon)
                                      ↑
                          [Qdrant :6333]  (kod semantic search)

[Todo UI :8788]  ←REST→  [agent-api :8787]
```

- **Claude Desktop** — birincil arayüz, MCP araçlarıyla todo/Jira/Slack/email yönetir
- **agent-api** — MCP SSE server + REST API (Express + SQLite)
- **N8N** — zamanlanmış arka plan görevleri (email/Slack tarama, Jira yazma)
- **Todo UI** — tarayıcıda bugünkü işler ve onay kuyruğu
- **Qdrant** — codebase semantic search (kod bağlamı için)

---

## Kurulum

### Gereksinimler
- [Docker Desktop](https://docs.docker.com/get-docker/)
- [Claude Code CLI](https://claude.ai/claude-code) (`claude` komutu erişilebilir olmalı)

### Tek komut

```bash
./setup.sh
```

Script şunları yapar:
1. Docker kontrolü
2. `.env` yoksa `.env-example`'dan kopyalar + kritik değişkenler için soru sorar
3. `docker compose up -d --build` — tüm servisleri başlatır
4. `claude mcp add agent-stack` — Claude Desktop MCP bağlantısını kurar
5. Skills'leri `~/.claude/commands/` klasörüne kopyalar

---

## Credentials — Nereden Alınır

### OpenAI API Key (zorunlu)
LLM çağrıları ve kod embeddings için.

1. [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)
2. **Create new secret key** → kopyala
3. `.env` → `OPENAI_API_KEY=sk-proj-...`

---

### Jira

**`JIRA_HOST`** — Atlassian URL'inden (https:// olmadan):
```
https://sirketadi.atlassian.net  →  sirketadi.atlassian.net
```

**`JIRA_EMAIL`** — Jira'ya giriş yaptığın email

**`JIRA_TOKEN`** — API token:
1. [https://id.atlassian.com/manage-profile/security/api-tokens](https://id.atlassian.com/manage-profile/security/api-tokens)
2. **Create API token** → bir isim ver → kopyala

---

### Slack

**`SLACK_WEBHOOK_URL`** — bildirim göndermek için (Daily Briefing, Sprint özeti):
1. [https://api.slack.com/apps](https://api.slack.com/apps) → **Create New App** → From scratch
2. Sol menü: **Incoming Webhooks** → Activate
3. **Add New Webhook to Workspace** → kanal seç → `https://hooks.slack.com/services/...`

**`SLACK_BOT_TOKEN`** — mesaj okumak için (Slack Monitor, opsiyonel):
1. Aynı app'te **OAuth & Permissions → Bot Token Scopes** ekle:
   `channels:history`, `im:history`, `users:read`
2. **Install to Workspace** → `xoxb-...` ile başlayan token

**`SLACK_CHANNEL_IDS`** — hangi kanalları okuyacak (virgülle ayrılmış):
- Slack'te kanala sağ tıkla → **View channel details** → Channel ID: `C05XXXXXXX`

---

### Email (Exchange)

**`EMAIL_HOST`** — IMAP sunucu adresi:
- Microsoft 365: `outlook.office365.com`
- Şirket Exchange: IT'den sor veya Outlook → File → Account Settings → Server Settings

**`EMAIL_USER`** — kurumsal email (`sen@sirket.com`)

**`EMAIL_PASSWORD`** — email şifresi (2FA açıksa IT'den app password al)

**`EMAIL_PORT`** / **`EMAIL_TLS`** — standart: `993` / `true`

Gmail'e geçince: `.env`'de `EMAIL_PROVIDER=gmail` yap, `GMAIL_ACCESS_TOKEN` ekle.

---

### N8N Şifresi

Kendi belirlediğin giriş bilgileri:
```
N8N_BASIC_AUTH_USER=admin
N8N_BASIC_AUTH_PASSWORD=güçlü-bir-şifre
```
N8N UI: [http://localhost:5678](http://localhost:5678)

---

### Workspace / Kod İndeksleme (opsiyonel)

```
ENABLE_CODE_CONTEXT=true
WORKSPACE_DIR=/Users/sen/Workspace    # repo'larının bulunduğu ana klasör
REPOS=backend-api,frontend-app         # o klasördeki hangi repo'lar (virgülle)
INGEST_SUBDIR=src                      # (opsiyonel) sadece bu alt klasörü indeksle
```

`WORKSPACE_DIR` içinde `backend-api/` ve `frontend-app/` klasörleri bulunmalı.

---

## Kurulum Sonrası Adımlar

### 1. N8N Jira Credentials

`docker compose up` ile N8N sıfırdan başladığında Jira credentials'ı yeniden eklemen gerekir:

1. [http://localhost:5678](http://localhost:5678) → giriş yap
2. **Settings → Credentials → Add credential → Jira Software Cloud API**
3. Email ve API Token'ı gir, kaydet
4. Sprint Manager ve Jira Triage workflow'larını aç
5. Jira node'larında credential'ı seç → kaydet → **Activate**

### 2. Kod İndeksleme (ENABLE_CODE_CONTEXT=true ise)

Kurulumdan sonra bir kez çalıştır (repo boyutuna göre 5-30 dk sürebilir):

```bash
docker compose exec agent_api node scripts/ingest_v2.js
```

Sonraki seferlerde sadece değişen dosyaları yeniden indekslemek için:
```bash
docker compose exec agent_api node scripts/reindex-changed-files.js
```

### 3. Claude Desktop MCP Bağlantısı

`setup.sh` otomatik yapar. Manuel gerekirse:
```bash
claude mcp add agent-stack --transport sse http://localhost:8787/mcp
```

---

## Günlük Kullanım

### Claude Desktop Skills

| Komut | Ne Yapar |
|---|---|
| `/brief` | Jira + Slack + email + todo'ları çeker, günlük plan üretir |
| `/standup` | Sprint standup özeti (dün/bugün/engel) |
| `/triage` | Jira service desk triage analizi |
| `/codegen` | Ticket için kod çözümü üretir |
| `/plan-task` | Serbest metin → todo listesi + Jira ticket |

### Todo UI

[http://localhost:8788](http://localhost:8788) — bugünkü işler, gecikmiş görevler, onay kuyruğu

**Onay Kuyruğu**: N8N arka planda email/Slack/Jira aksiyonlarını hazırlar, burada "Onayla" dersen gerçekleşir.

### DRY_RUN Modu

`.env`'de `DRY_RUN=true` (varsayılan) → tüm write işlemleri onay kuyruğuna düşer, hiçbir şey otomatik gönderilmez.

`DRY_RUN=false` → Jira yorumları ve Slack mesajları onaylanınca gerçekten gönderilir. Email taslakları her zaman onay gerektirir.

---

## N8N Workflow'ları

| Workflow | Zaman | Aktif? | Açıklama |
|---|---|---|---|
| Daily Briefing | Hafta içi 08:00 | ✅ Otomatik | Slack'e sabah özeti |
| Jira Service Desk Triage | Hafta içi 09:30 | ✅ Otomatik | Service desk biletlerini analiz et |
| Sprint Manager | Pzt + Cum 09:30 | ✅ Otomatik | Sprint durumu özeti |
| Jira Write Actions | Hafta içi 10:30 | Manuel aktif et | LLM → Jira yorum önerileri → onay kuyruğu |
| Email Monitor Exchange | Her 15 dk | Manuel aktif et | Okunmamış mailler → onay kuyruğu |
| Slack Monitor | Her 5 dk | Manuel aktif et | DM/@mention → onay kuyruğu |

"Manuel aktif et" olanlar için N8N UI'dan workflow'u aç → **Activate** toggle'ını aç (önce credentials'ı yapılandır).

---

## Erişim URL'leri

| Servis | URL |
|---|---|
| Agent API | http://localhost:8787 |
| Todo UI | http://localhost:8788 |
| N8N | http://localhost:5678 |
| Qdrant | http://localhost:6333 |

---

## Sağlık Kontrolü

```bash
curl localhost:8787/health
```

Tüm servisler:
```bash
docker compose ps
```

Loglar:
```bash
docker compose logs -f agent_api
docker compose logs -f n8n
```
