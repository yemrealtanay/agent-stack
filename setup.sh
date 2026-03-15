#!/bin/bash
set -e

# ─── Colors ────────────────────────────────────────────────────────────────────
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo ""
echo "🤖 agent-stack kurulum başlıyor..."
echo "══════════════════════════════════"

# ─── Docker Kontrolü ──────────────────────────────────────────────────────────
if ! command -v docker &> /dev/null; then
    echo -e "${RED}✗ Docker bulunamadı. Lütfen Docker Desktop'ı kur: https://docs.docker.com/get-docker/${NC}"
    exit 1
fi

if ! docker info &> /dev/null; then
    echo -e "${RED}✗ Docker çalışmıyor. Lütfen Docker Desktop'ı başlat.${NC}"
    exit 1
fi

echo -e "${GREEN}✓ Docker çalışıyor${NC}"

# ─── .env Kurulumu ────────────────────────────────────────────────────────────
if [ ! -f .env ]; then
    cp .env-example .env
    echo -e "${GREEN}✓ .env oluşturuldu (.env-example'dan kopyalandı)${NC}"
    echo ""
    echo -e "${YELLOW}Gerekli değişkenleri giriniz:${NC}"
    echo ""

    read -p "OpenAI API Key (embeddings için zorunlu): " OPENAI_API_KEY_VAL
    if [ -n "$OPENAI_API_KEY_VAL" ]; then
        sed -i.bak "s|OPENAI_API_KEY=.*|OPENAI_API_KEY=$OPENAI_API_KEY_VAL|" .env
    fi

    read -p "Jira Host (örn: sirket.atlassian.net): " JIRA_HOST_VAL
    if [ -n "$JIRA_HOST_VAL" ]; then
        sed -i.bak "s|JIRA_HOST=.*|JIRA_HOST=$JIRA_HOST_VAL|" .env
    fi

    read -p "Jira Email: " JIRA_EMAIL_VAL
    if [ -n "$JIRA_EMAIL_VAL" ]; then
        sed -i.bak "s|JIRA_EMAIL=.*|JIRA_EMAIL=$JIRA_EMAIL_VAL|" .env
    fi

    read -s -p "Jira API Token: " JIRA_TOKEN_VAL
    echo ""
    if [ -n "$JIRA_TOKEN_VAL" ]; then
        sed -i.bak "s|JIRA_TOKEN=.*|JIRA_TOKEN=$JIRA_TOKEN_VAL|" .env
    fi

    echo ""
    echo -e "${YELLOW}N8N web arayüzü için giriş bilgisi:${NC}"
    read -p "N8N Kullanıcı Adı (varsayılan: admin): " N8N_USER_VAL
    N8N_USER_VAL="${N8N_USER_VAL:-admin}"
    sed -i.bak "s|N8N_BASIC_AUTH_USER=.*|N8N_BASIC_AUTH_USER=$N8N_USER_VAL|" .env

    N8N_PASS_VAL=""
    while [ -z "$N8N_PASS_VAL" ]; do
        read -s -p "N8N Şifresi (zorunlu): " N8N_PASS_VAL
        echo ""
        if [ -z "$N8N_PASS_VAL" ]; then
            echo -e "${RED}N8N şifresi boş olamaz.${NC}"
        fi
    done
    sed -i.bak "s|N8N_BASIC_AUTH_PASSWORD=.*|N8N_BASIC_AUTH_PASSWORD=$N8N_PASS_VAL|" .env

    read -p "Slack Webhook URL (opsiyonel, Enter'la geç): " SLACK_WEBHOOK_VAL
    if [ -n "$SLACK_WEBHOOK_VAL" ]; then
        sed -i.bak "s|SLACK_WEBHOOK_URL=.*|SLACK_WEBHOOK_URL=$SLACK_WEBHOOK_VAL|" .env
    fi

    read -p "Workspace klasörü (örn: /Users/kullanici/Workspace): " WORKSPACE_VAL
    if [ -n "$WORKSPACE_VAL" ]; then
        sed -i.bak "s|WORKSPACE_DIR=.*|WORKSPACE_DIR=$WORKSPACE_VAL|" .env
    fi

    rm -f .env.bak
    echo ""
    echo -e "${GREEN}✓ .env yapılandırıldı${NC}"
else
    echo -e "${GREEN}✓ .env zaten mevcut, kullanılıyor${NC}"
fi

# ─── Docker Compose ───────────────────────────────────────────────────────────
echo ""
echo "📦 Docker servisleri başlatılıyor..."
docker compose up -d --build

echo ""
echo -e "${GREEN}✓ Tüm servisler başlatıldı${NC}"

# ─── Servis Durumu ────────────────────────────────────────────────────────────
echo ""
echo "🔍 Servis durumu kontrol ediliyor..."
sleep 5

if curl -sf http://localhost:8787/health > /dev/null 2>&1; then
    echo -e "${GREEN}✓ Agent API: http://localhost:8787${NC}"
else
    echo -e "${YELLOW}⚠ Agent API henüz hazır değil, birkaç saniye bekle${NC}"
fi

# ─── Claude MCP Konfigürasyonu ────────────────────────────────────────────────
echo ""
echo "🔗 Claude Desktop MCP bağlantısı kuruluyor..."

if command -v claude &> /dev/null; then
    if claude mcp add agent-stack --transport sse http://localhost:8787/mcp 2>/dev/null; then
        echo -e "${GREEN}✓ MCP bağlantısı kuruldu: agent-stack${NC}"
    else
        echo -e "${YELLOW}⚠ MCP bağlantısı manuel kurulumu gerekiyor (zaten eklenmiş olabilir)${NC}"
    fi
else
    echo -e "${YELLOW}⚠ Claude CLI bulunamadı — MCP bağlantısını manuel kur:${NC}"
    echo "   claude mcp add agent-stack --transport sse http://localhost:8787/mcp"
fi

# ─── Skills Konfigürasyonu ────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -d "$SCRIPT_DIR/.claude/commands" ]; then
    CLAUDE_DIR="$HOME/.claude"
    mkdir -p "$CLAUDE_DIR/commands"
    cp -n "$SCRIPT_DIR/.claude/commands/"*.md "$CLAUDE_DIR/commands/" 2>/dev/null || true
    echo -e "${GREEN}✓ Skills kopyalandı: ~/.claude/commands/${NC}"
fi

# ─── Özet ─────────────────────────────────────────────────────────────────────
echo ""
echo "══════════════════════════════════"
echo -e "${GREEN}🎉 Kurulum tamamlandı!${NC}"
echo ""
echo "📍 Erişim URL'leri:"
echo "   Agent API:  http://localhost:8787"
echo "   Todo UI:    http://localhost:8788"
echo "   N8N:        http://localhost:5678"
echo "   Qdrant:     http://localhost:6333"
echo ""
echo "🤖 Claude Desktop'ta kullanmak için:"
echo "   /brief    — Günlük brifing"
echo "   /triage   — Jira triage"
echo "   /standup  — Sprint özeti"
echo "   /codegen  — Ticket kod çözümü"
echo "   /plan-task — Yeni iş planla"
echo ""
echo "📝 DRY_RUN=true (varsayılan) — gerçek işlemler için .env'de false yap"
echo ""
