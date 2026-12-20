# Bot de figurinhas para WhatsApp

Mande uma foto, um GIF ou um vídeo para o bot e ele devolve uma figurinha. Usa a [API oficial do WhatsApp](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started), então o seu número pessoal não corre risco de bloqueio.

| O que mandar | O que volta |
| --- | --- |
| Foto | Figurinha |
| Vídeo ou GIF | Figurinha animada, sem som, de até 8 segundos |
| Qualquer um, com *corta* na legenda | Figurinha que preenche o quadrado todo, sem bordas |
| Texto | As instruções |

O bot funciona no privado, não em grupos. Com o número de teste da Meta, até 5 pessoas podem usar.

## Configuração

Você precisa do [Node.js](https://nodejs.org) 20.12 ou mais novo e de uma conta no Facebook.

### 1. Crie o app

Em [developers.facebook.com/apps](https://developers.facebook.com/apps), clique em **Create App** e escolha o caso de uso **Connect with customers through WhatsApp**.

### 2. Pegue os dados e cadastre quem vai usar

Em **API Setup**:

- copie o **Phone number ID** do número de teste e o **ID da conta** do WhatsApp (WhatsApp Business Account ID, ou Messaging account ID)
- clique em **Generate access token** e copie o token
- em **To**, adicione o seu número e os dos seus amigos, até 5. Cada um recebe um código para confirmar

Em **App settings > Basic**, copie o **App secret**.

### 3. Preencha o `.env`

Copie o arquivo `.env.example` com o nome `.env` e preencha:

| Campo | Valor |
| --- | --- |
| `WHATSAPP_TOKEN` | O token de acesso |
| `PHONE_NUMBER_ID` | O ID do número de teste (não é o telefone) |
| `WABA_ID` | O ID da conta do WhatsApp |
| `APP_SECRET` | A chave secreta do app |
| `VERIFY_TOKEN` | Uma senha que você inventa, sem espaços |

### 4. Ligue o bot

```bash
npm install
npm start
```

Ele abre um endereço público temporário com o Cloudflare Tunnel, sem precisar de conta, e mostra a **Callback URL**. Deixe a janela aberta.

### 5. Cadastre o webhook (só na primeira vez)

No painel, abra **Use cases > Customize > Configuration**. Em alguns apps fica em **WhatsApp > Configuration**.

1. Cole a **Callback URL** e o seu `VERIFY_TOKEN` e salve.
2. Na lista que aparece, assine o campo **messages**.

Nas próximas vezes o endereço muda, mas o bot avisa a Meta sozinho.

### 6. Publique o app

Enquanto o app está em modo de desenvolvimento, a Meta pode entregar só os testes do painel, e não as mensagens reais. Para publicar, ela pede o link de uma política de privacidade. Use o `PRIVACIDADE.md` deste projeto: preencha o contato, suba para o GitHub e cole o link em **App settings > Basic**.

Agora mande uma foto para o número de teste.

## Token que não vence

O token do passo 2 dura pouco. Para um definitivo, em **Business Settings > System users**:

1. crie um usuário do sistema
2. em **Assign assets**, dê a ele controle do app e da conta do WhatsApp
3. gere um token com as permissões `whatsapp_business_messaging` e `whatsapp_business_management`

## Problemas comuns

**O bot liga, mas não responde**: confira os passos 5 (campo **messages** assinado) e 6 (app publicado).

**"Recipient phone number not in allowed list"**: falta cadastrar essa pessoa no passo 2.

**"O token venceu ou está errado"**: gere outro, de preferência o definitivo.

**"ffmpeg não encontrado"**: rode `node node_modules/ffmpeg-static/install.js`.

## Como o código está dividido

| Arquivo | Responsabilidade |
| --- | --- |
| `src/index.js` | Liga tudo na ordem certa |
| `src/servidor.js` | Recebe os avisos da Meta e confere a assinatura |
| `src/mensagens.js` | Decide como responder a cada mensagem |
| `src/figurinha.js` | Converte o arquivo para WebP 512x512 |
| `src/whatsapp.js` | Conversa com a API do WhatsApp |
| `src/fila.js` | Faz uma figurinha por vez |
| `src/tunel.js` | Abre o endereço público no seu PC |
| `src/config.js` | Opções e leitura do `.env` |

`npm test` roda o bot inteiro contra uma imitação da API, sem precisar de conta na Meta.

## Segurança

O `.env` guarda as senhas do bot e já está no `.gitignore`. Não mande para ninguém. Se vazar, gere outro token e troque o App secret.
