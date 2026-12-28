# Domus PDF

Aplicativo desktop para Windows. Visualiza, une, organiza, edita e prepara formulários PDF no computador. A assinatura no portal gov.br é uma etapa externa e online.

## Executar

Instale o Node.js 22.13 ou superior. Na pasta do projeto, execute:

```powershell
npm install
npm start
```

Depois da primeira execução, você também pode abrir o aplicativo com dois cliques em `Iniciar Domus PDF.cmd`.

## Integração com o Windows

O executável empacotado fica em `dist\Domus PDF-win32-x64\Domus PDF.exe`. Para adicioná-lo ao Menu Iniciar, ao **Abrir com** e ao menu de contexto dos PDFs, execute `Integrar Domus ao Windows.cmd` com dois cliques. A integração vale apenas para o usuário atual. No Windows 11, a opção **Abrir no Domus PDF** pode aparecer em **Mostrar mais opções**.

Para tornar o Domus o aplicativo padrão de PDFs, abra **Configurações > Aplicativos > Aplicativos padrão**, procure a associação de `.pdf` e escolha **Domus PDF**. O Windows exige essa escolha manual; a integração não altera o padrão automaticamente.

Para remover os atalhos e associações adicionados, execute `Remover integracao do Domus.cmd`. Se o Domus for o aplicativo padrão para PDF, escolha outro aplicativo padrão nas configurações antes de remover a integração. A remoção preserva os arquivos do aplicativo.

O executável empacotado não recebe automaticamente alterações feitas no código. Para gerar uma nova versão, use Node.js 22.13 ou superior e execute `npm run package:windows`. O comando não sobrescreve `dist\Domus PDF-win32-x64`: preserve ou renomeie a versão anterior antes de gerar outra. A nova versão será criada no mesmo caminho registrado. Antes de mudar o projeto de pasta, remova a integração e, no novo local, execute novamente `Integrar Domus ao Windows.cmd`.

Adicione pelo menos dois PDFs, organize-os com as setas e escolha **Unir arquivos**. Selecione onde salvar o resultado. O aplicativo aceita arquivos arrastados do Explorador de Arquivos.

Para ler um documento, selecione **Visualizar PDF** no menu e abra um arquivo. Também é possível visualizar um PDF da lista de união pelo botão de visualização ou abrir o arquivo unido pela mensagem de conclusão. Use as setas e os botões de zoom para navegar.

Em **Organizar páginas**, abra um PDF e use as miniaturas para arrastar, reordenar pelas setas, girar ou remover páginas. Use **Desfazer** para reverter ações e **Salvar PDF** para criar outro arquivo; a ferramenta não permite salvar sobre o original.

Em **Editar PDF**, escolha uma ferramenta e clique na página para adicionar texto, imagens PNG/JPEG ou anotações. Para destacar, arraste sobre a área desejada; o destaque é uma anotação PDF. Os comentários também são salvos como anotações PDF. Use **Desfazer** para remover a última adição e **Salvar PDF** para criar outro arquivo, sem sobrescrever o original. Nesta etapa não é possível alterar texto já existente; o texto novo usa fonte Helvetica e caracteres não suportados pela fonte serão informados ao salvar.

Em **Preparar formulário**, abra um PDF, escolha o tipo de campo e arraste na página para posicioná-lo. É possível adicionar campos de texto, caixas de seleção, botões de opção, listas suspensas e campos vazios de assinatura. Selecione um campo para ajustar nome, posição, tamanho e opções; clique em **Aplicar propriedades**. Para botões de opção relacionados, crie pelo menos dois campos com o mesmo nome e valores diferentes. Os campos existentes no PDF são preservados, mas ainda não podem ser alterados nesta ferramenta.

**Detectar nesta página** usa OCR em português no computador, inclusive em documentos digitalizados. A detecção é aproximada e depende de pistas no texto, como rótulos terminados em dois-pontos e marcas reconhecidas de seleção; ela pode não identificar todos os campos ou posicioná-los corretamente. Selecione e revise cada sugestão, aceitando-a ou removendo-a antes de salvar. Também é possível criar campos manualmente. Formulários XFA não são suportados. Para preencher os campos criados, use um leitor de PDF compatível com formulários interativos.

O campo de assinatura criado é apenas um campo vazio, não uma assinatura. Para assinar com o gov.br, salve o formulário, use **Abrir gov.br** e siga as etapas do portal com sua própria conta; o portal permite escolher o local da assinatura. O Domus não envia o documento automaticamente nem acessa credenciais gov.br. A assinatura no portal exige internet.

Antes de unir, organizar, editar ou preparar um formulário, o aplicativo pede confirmação sobre assinaturas digitais: se os PDFs forem assinados, as assinaturas não serão válidas no arquivo gerado. O aviso é exibido para todos os PDFs, sem verificar se possuem assinaturas.

Na união, os documentos de origem não são alterados, a menos que você escolha explicitamente um deles como destino e confirme a substituição. PDFs protegidos por senha não são suportados. A união copia as páginas; formulários interativos, marcadores e outras informações do documento original podem não ser preservados. Ao organizar, links, marcadores e campos que apontam para páginas removidas podem deixar de funcionar. Arquivos muito grandes podem exigir bastante memória.

Para executar os testes: `npm test`.

---

## About DOMUS
**DOMUS** (*Do Only My Useful Solutions* — Latin for *home*) is a personal suite of open-source, local-first software, utilities, and automations designed to solve real, everyday problems.

Instead of relying on bloated, closed, or cloud-dependent tools, every project under the DOMUS banner is built around four principles: **build only what is useful, keep data under local control, maintain full transparency through open source, and leverage AI as a force multiplier** to turn practical needs into reliable, auditable solutions.
