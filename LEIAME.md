# Plataforma de eventos — inscrição, credenciamento e certificados

Site estático (GitHub Pages) com banco no Supabase. Um único site atende vários eventos; cada evento é criado e configurado pela tela de administração, sem mexer em código.

## Os três módulos

| Página | Quem usa | Acesso | O que faz |
|---|---|---|---|
| `evento.html?e=ENDERECO` | Participante | Público | Inscrição (com escolha de oficinas e vagas), QR code, recuperação do QR, programação e emissão do certificado |
| `presenca.html?t=…` | Participante | Público (QR do telão) | Registro de presença por período |
| `credenciamento.html?e=ENDERECO` | Equipe | PIN do evento | **Leitura do QR** (verde/vermelho/cinza, uso único) e **Inscritos** (números, vagas por oficina, busca, credenciar sem QR, desfazer) |
| `admin.html` | Organização | Login (e-mail e senha) | Criar, duplicar e excluir eventos; dados, logo, cores, formulário, oficinas e vagas, programação, períodos de presença, certificado, inscrições, PIN, administradores |

Também há `index.html` (lista pública dos eventos publicados), `certificado.html` e `validar.html` (validação pública do certificado pelo código ou QR impresso nele).

## Instalar (uma vez)

1. **Supabase.** Crie um projeto novo (o plano gratuito basta). Use um projeto separado do da Semana do Extensionista: os nomes das tabelas são os mesmos.
2. **Banco.** No *SQL Editor*, cole o `supabase.sql` inteiro e clique em **Run**. Pode rodar de novo sempre que houver atualização: nada é apagado. O arquivo não tem senhas nem PINs, então pode ficar no GitHub.
3. **Primeiro administrador.** Em *Authentication → Users → Add user → Create new user*, crie seu usuário (e-mail e senha, marque *Auto Confirm User*). Depois, no *SQL Editor*, rode a linha que está no fim do `supabase.sql`, com o seu e-mail. (Se você entrar no `admin.html` antes disso, a própria tela mostra a linha pronta.)
4. **config.js.** Em *Project Settings → API* (ou *API Keys*), copie a **URL do projeto** e a chave **pública** (`anon` ou `sb_publishable_…`) para `SUPABASE_URL` e `SUPABASE_KEY`. **Nunca** use a chave `service_role`/secret.
5. **Publicar.** Suba a pasta para um repositório no GitHub e ative o **GitHub Pages** (*Settings → Pages → branch `main`, pasta raiz*). A câmera do credenciamento só funciona em https, e o GitHub Pages já serve assim.
6. **Recuperação de senha (opcional).** Em *Authentication → URL Configuration*, coloque o endereço do `admin.html` publicado em *Site URL* e em *Redirect URLs*. Assim, “Esqueci a senha” e os convites (*Invite user*) voltam para a tela de administração.

## Criar um evento

1. Em `admin.html`, **+ Novo evento**: nome e endereço (vira o link `evento.html?e=endereco`).
2. Percorra as abas e clique em **Salvar** (ou Ctrl+S):
   - **Geral:** textos, data e local (entram no certificado), *Publicado*, *Inscrições abertas*, encerramento automático e limite total.
   - **Aparência:** cor principal, logo, imagem de capa e faixa de logos do rodapé.
   - **Formulário:** instituição e município opcionais/obrigatórios/ocultos, perguntas adicionais (texto, lista de opções, sim/não), mínimo e máximo de oficinas por pessoa, texto da LGPD.
   - **Oficinas:** nome, horário, local, descrição e vagas (vazio = sem limite). O banco garante que a vaga nunca é ultrapassada, mesmo com inscrições simultâneas. Oficina com inscritos não pode ser excluída; desmarque *Ativa*.
   - **Programação:** atividades por dia.
   - **Presença:** períodos (dia, nome, horas). Depois de salvar, cada período ganha **Abrir/Fechar lista** e **Exibir QR (telão)**. *Credenciamento conta como presença* resolve a abertura sem QR.
   - **Certificado:** quem recebe (frequência mínima, quem se credenciou ou todos), carga horária fixa ou somada pelos períodos, imagem de fundo (A4 deitado, 3508 × 2480 px), texto com variáveis (`{nome}`, `{evento}`, `{periodo}`, `{local}`, `{carga_horaria}`, `{oficinas}`…), posição do texto, assinaturas com imagem e QR de validação. A prévia ao lado atualiza enquanto você edita.
   - **Acesso e links:** links para divulgar, **PIN do credenciamento** (guardado criptografado), duplicar e excluir.
3. Marque *Publicado* e *Inscrições abertas* e divulgue o link de inscrição. O link do credenciamento e o PIN vão só para a equipe.

**Reaproveitar:** *Duplicar este evento* copia aparência, formulário, oficinas, programação, períodos e certificado, sem inscrições. É o jeito mais rápido de montar a edição seguinte.

## No dia do evento

- **Credenciamento:** cada pessoa da equipe abre o link no celular, informa o nome e o PIN e liga a câmera. Verde = entregar material; vermelho = QR já usado (mostra hora e quem validou); cinza = código inexistente. A aba **Inscritos** mostra os números e as vagas por oficina e permite credenciar quem perdeu o QR (busca pelo nome).
- **Presença:** na administração, aba Presença, **Abrir lista** e **Exibir QR (telão)**. Ao final, **Fechar lista**. Presenças esquecidas podem ser corrigidas na aba Inscrições (clique no nome).
- **Certificados:** marque *Emissão liberada*. Cada participante emite o seu pela página do evento. Para gerar todos de uma vez, use **Gerar todos os certificados** (um PDF com uma página por pessoa).

## Segurança e LGPD

- Todas as tabelas ficam fechadas (RLS sem políticas). O site só usa funções do banco que conferem quem está pedindo: o público só consegue se inscrever, recuperar o próprio QR e emitir o próprio certificado (com e-mail e os 4 últimos dígitos do telefone).
- O credenciamento exige o PIN **daquele** evento; um PIN não abre outro evento. Administradores logados no mesmo navegador entram sem PIN.
- Eventos em rascunho (não publicados) ficam invisíveis ao público.
- As imagens vão para o bucket público `eventos` do Storage; só administradores enviam ou apagam.
- Depois do evento, exporte a planilha (aba Inscrições) e, se for o caso, exclua o evento para apagar os dados pessoais.

## Arquivos

`config.js` (chaves do Supabase) · `comum.js` (acesso ao banco, login, utilitários) · `cert.js` (desenho do certificado) · `estilo.css` · `admin.js` · `supabase.sql` · `lib/` (QR code, leitor de câmera) · `fonts/`.
