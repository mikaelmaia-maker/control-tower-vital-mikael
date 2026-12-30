/* Endereço de cada sigla de destino. Fonte: planilhas "Endereços Operações & KA" (Mercado Livre) e "INFORMAÇÕES OPERAÇÕES" (Shopee), lidas em 30/12/2026.
   Coordenada: link do Google Maps da planilha ou o número exato do endereço no Google Maps. Sigla sem endereço certo fica de fora: o painel mostra "Destino sem endereço". */
const DESTINOS = Object.fromEntries(`
BRARS1|-29.9893724,-51.1788932|Av. dos Estados, 30, Porto Alegre/RS
BRBA01|-12.8265715,-38.3555896|Portão, Lauro de Freitas/BA
BRBA02 BRXBA2|-12.7309619,-38.3941005|Rod. BA-093, km 4,5, Simões Filho/BA
BRPR01 SPR11|-25.5643,-49.4142|R. Ubirajara Savio Torres, 354, Araucária/PR
BRRC01|-23.424666,-46.792777|R. Pista Lateral, 127, Anhanguera, São Paulo/SP
BRRC03|-23.6397297,-46.8433633|Av. Isaltino Victor de Moraes, 437, Embu das Artes/SP
BRRC05|-23.119767,-47.008151|Estr. Joaquim Bueno Neto, 9305, Itupeva/SP
BRRJ02|-22.79311,-43.35697|Rod. Pres. Dutra, 4674, São João de Meriti/RJ
BRRS03|-30.0992043,-51.3437776|BR-116, km 297, Guaíba/RS
BRRS04|-29.893399,-51.061229|Rod. Mário Quintana (ERS-118), 10250, Gravataí/RS
BRSC02|-27.4022914,-48.6215069|Av. Papenborg, 2400, Gov. Celso Ramos/SC
BRSP02|-23.3481707,-46.8660592|Av. Dr. Antonio João Abdalla, 3333, Cajamar/SP
BRSP04|-23.329389,-46.8516061|Av. Antonio Candido Machado, 3100, Cajamar/SP
BRSP06|-23.462034,-47.0429898|Rod. Castelo Branco, km 46
BRSP10|-23.2918,-46.7863|Rod. Pres. Tancredo Neves, km 45
BRSP11 BRXSP10|-23.4677768,-46.4542293|R. Concretex, 800, Cumbica, Guarulhos/SP
BRSP29|-23.3649909,-46.8488496|Av. Ribeirão dos Cristais, 2500, Cajamar/SP
BRSP31|-23.7713245,-46.6037327|R. Capivari, 200, Batistini, São Bernardo do Campo/SP
BRXRS1 SRS9|-29.8420853,-51.2720596|R. Amilton da Silva Amorim, 86, Nova Santa Rita/RS
BRXSC2 SSC9|-27.3904797,-48.6315457|BR-101, km 181,5, Biguaçu/SC
BRXSP5|-21.298555,-47.7421302|Cravinhos/SP (P724+CX)
BRXSP7|-22.2750388,-49.0955722|Rod. Marechal Rondon (SP-300), km 348
BRXSP9 BRXSP24|-23.3945,-46.824|Rod. Anhanguera, km 31,7, Cajamar/SP
BRXSP11|-22.1497982,-51.3849553|R. Mário Ramos, 230, Presidente Prudente/SP
BRXSP14 SSP13|-22.1467087,-49.9519472|Av. Eugênio Coneglian, 3550, Marília/SP
BRXSP17|-23.311309,-46.8264317|Estr. dos Cristais, Franco da Rocha/SP
BRXSP18|-23.6484764,-46.5262207|Av. dos Estados, 5160, Santo André/SP
BRXSP22|-23.4030359,-46.4059281|Av. Paschoal Thomeu, 2585, Guarulhos/SP
BRXSP23|-22.8560459,-47.1439741|Estr. Mun. Joannine Caumo, 302, Techno Park, Campinas/SP
BRXSP27 SSP58|-23.5092633,-46.8422555|Av. Piramboia, 3254, Barueri/SP
ARENA SSP5 BRXSP1|-23.510789,-46.8216593|R. Jussara, 1250, Tamboré, Barueri/SP
SSP60 SSP67 FMH-SAO-31|-23.5093148,-46.8247533|R. Jussara, 510, Barueri/SP
JETMG1|-19.8928315,-44.056313|R. Hibisco, 300, Chácara Boa Vista, Contagem/MG
SC_ZS|-23.6703766,-46.7053262|Av. das Nações Unidas, 21476, São Paulo/SP
SDF3|-16.0482483,-47.992017|DF-290, 60, Santa Maria, Brasília/DF
SES1|-20.173548,-40.2276475|Av. Principal 1, Civit II, Serra/ES (Campo Log II)
SES2|-20.7988796,-41.1537742|Morro Grande, Cachoeiro de Itapemirim/ES
SES3|-19.2302643,-40.0924392|Rod. Gov. Mário Covas, Linhares/ES
SES6|-20.1653333,-40.2229444|R. F, 329, Civit II, Serra/ES
SGO3|-16.8593012,-49.2523863|BR-153, lote 08, Zona de Expansão Empresarial
SMG1|-19.961632,-44.0209088|Av. Gen. David Sarnoff, 4500, Contagem/MG
SMG2|-21.7412857,-43.4457315|BR-040, km 783, Juiz de Fora/MG
SMG4|-19.4766005,-42.5137223|R. Ricardo Caram Guimarães, 73, Ipatinga/MG
SMG10|-20.1179463,-44.9068693|Rod. Pres. Tancredo Neves, 6050, Divinópolis/MG
SMG15 XMG1 BRXMG1|-19.8584474,-44.0562935|R. das Contendas, 1000, Contagem/MG
SMG18|-19.8556514,-44.0660953|R. das Contendas, 1807, Contagem/MG
SMG22|-19.8449028,-44.0754105|BR-040, km 519 (CRG), Contagem/Ribeirão das Neves/MG
SPR1|-25.4832265,-49.2628821|R. São Bento, 2143, Hauer, Curitiba/PR
SPR2|-23.2840715,-51.232575|Av. Tiradentes, 7100, Londrina/PR
SPR3|-24.9553834,-53.3991986|R. Pedro Luiz Boaretto, 743, Cascavel/PR
SPR4 SPR4.SOW.DIR.VEN|-26.1836435,-52.6687734|BR-158, São Bráz, Pato Branco/PR
SPR5|-25.381026,-51.5079614|BR-277, km 348, Guarapuava/PR
SPR6|-23.3990677,-52.0026919|BR-376, 13461, Maringá/PR
SPR7|-25.1767042,-50.102157|BR-376, 36000, Ponta Grossa/PR
SPR8 SPR10|-25.3489911,-49.0583524|BR-116, 1500, Campina Grande do Sul/PR
SPR9|-24.9789025,-53.384001|BR-277, km 592, 1250, Cascavel/PR
SPR12|-23.4489722,-52.0026389|Rod. Oswaldo Pacheco de Lacerda, 1775, Maringá/PR
SRJ5|-22.329082,-43.13272|BR-040, km 50, Pedro do Rio, Petrópolis/RJ
SRJ15 HUB-LRJ-27|-22.72861,-43.6333849|Rod. Pres. Dutra, 25551, Queimados/RJ
SRS1|-30.0000661,-51.1641366|R. da Várzea, 481, Porto Alegre/RS
SRS2|-31.7419111,-52.3645875|Av. Pres. João B. M. Goulart, 8831, Pelotas/RS
SRS3|-29.707351,-53.754731|Rod. RST-287, 3250, Santa Maria/RS
SRS4 SRS11|-29.003774,-51.197317|Estr. das Indústrias, 2030, Flores da Cunha/RS
SRS5|-28.2562587,-52.4553182|R. Alonso de Camargo, 560, Passo Fundo/RS
SRS8 SRS12|-29.8059375,-51.1710257|R. 20 de Agosto, 1204, Sapucaia do Sul/RS
SRS10|-29.5324615,-51.9159459|BR-386, km 356, Lajeado/RS
SSC1|-26.3631815,-48.858345|BR-101, 46659, Joinville/SC
SSC2|-27.4835316,-48.6815419|R. Edgard Hoffmann, 406, Biguaçu/SC
SSC3|-26.9170249,-48.9388281|R. Madre Paulina, 560, Gaspar/SC
SSC5|-28.6653493,-49.2033662|Rod. Genésio Mazon, 4210, Morro da Fumaça/SC
SSC7|-27.8240726,-50.3690911|R. Heliodoro Muniz, 1590, Lages/SC
SSC8 SOC-SC1|-26.8865864,-48.7312218|Rod. Jorge Lacerda, 1010, Itajaí/SC
SSC10|-26.4637538,-48.7525288|BR-101, km 64, Araquari/SC
SSP8|-23.1384416,-45.7568034|Rod. Pres. Dutra, km 134, Caçapava/SP
SSP9|-22.5527513,-47.3699989|SP-330, km 146, DVR Business Park, Limeira/SP
SSP17|-23.7265033,-46.5983924|Estr. Sadae Takagi, 2235, São Bernardo do Campo/SP
SSP21|-23.5719802,-46.5999548|Av. Henry Ford, 654, Mooca, São Paulo/SP
SSP24|-23.1035715,-48.9460376|R. Luís Scarceli, 254, Avaré/SP
SSP26|-20.556263,-47.4446412|R. Joaquim Corrêa Júnior, 3230, Franca/SP
SSP37|-22.8090583,-47.1858554|Rod. Adauto Campo Dall'Orto, 1
SSP38|-23.0592138,-47.0516586|Condomínio Citlog Viracopos
SSP45|-23.5495622,-46.474422|Av. Jean Khoury Farah, 400, São Paulo/SP
SSP54 SOC-SP18 SOC-SP35|-22.7408302,-47.5699108|Estr. N. Sra. da Conceição, 1000, Piracicaba/SP
SSP55|-21.206607,-47.751895|Rod. Abrão Assed, 44963, Ribeirão Preto/SP
SSP57|-23.495105,-46.5662746|R. Sd. Alcebíades Bobadilha da Cunha, 559, São Paulo/SP
FMH-BHZ-10|-19.9709465,-44.0035274|Av. Manoel Afonso de Paiva, 211, Belo Horizonte/MG
HUB-LMG-05|-19.8668405,-44.047878|Av. Wilson Tavares Ribeiro, 1400, Contagem/MG
HUB-LPR-01|-25.4293522,-49.1982956|R. Altônia, 238, Pinhais/PR
HUB-LRJ-04|-22.8670495,-43.5735209|Av. Brasil, 43609, Campo Grande, Rio de Janeiro/RJ
HUB-LRJ-29 SOC-RJ4|-22.949545,-43.3723945|Estr. dos Bandeirantes, 3091, Rio de Janeiro/RJ
HUB-LRJ-32|-22.8309931,-43.2438789|Av. Vinte de Janeiro (HLOG Galeão), Rio de Janeiro/RJ
HUB-LSC-11|-28.8617339,-49.4512456|R. Guedes de Souza Machado, s/n, Maracajá/SC
HUB-LSP-12|-23.4229623,-46.5229834|R. Dr. Ricardo Ferreira dos Reis, 132, Guarulhos/SP
HUB-LSP-55|-21.2085031,-47.7526163|R. Miryan Strambi, 170, Ribeirão Preto/SP
HUB-LSP-60|-23.5466369,-46.8182092|Av. Benedito Alves Turíbio, 959, Osasco/SP
HUB-LSP-62|-22.7408302,-47.5699108|Estr. N. Sra. da Conceição, Piracicaba/SP
HUB-LSP-64|-23.6971051,-46.4794151|Av. Papa João XXIII, 3740, Mauá/SP
HUB-LSP-77|-23.4146348,-46.3664142|Rod. Pres. Dutra, 17744, Guarulhos/SP
HUB-LSP-93|-23.6540984,-46.5083585|Av. dos Estados, 7328, Santo André/SP
HUB-LSP-100|-23.1311742,-46.944306|Av. N. Sra. Auxiliadora, 901, Jundiaí/SP
SOC-ES2|-20.3607085,-40.4217039|Av. Guarapari, s/n (Log Viana II), Viana/ES
SOC-GO2|-16.6323658,-49.2089972|Alameda Aeroporto, s/n, Santa Genoveva, Goiânia/GO
SOC-MG2|-19.98034,-44.26147|Av. Parque B, 347, Betim/MG
SOC-MG4|-19.8816702,-44.0618107|Av. Um, 800, Tapera, Contagem/MG
SOC-PR1 SOC-PR1-EX|-25.3491937,-49.0587166|Rod. Régis Bittencourt, 1500, Campina Grande do Sul/PR
SOC-RJ1|-22.8000908,-43.3505624|Av. Arthur Antônio Sendas, 999, São João de Meriti/RJ
SOC-SP7|-23.0925202,-46.96646|R. Wagner Luiz Bevilacqua, 525, Louveira/SP
SOC-SP8|-23.7191,-46.5995|Log São Bernardo do Campo, Alves Dias/SP
SOC-SP25|-23.45395,-46.4458341|Estr. Velha Guarulhos São Miguel, 1814, Guarulhos/SP
XPT-LES-93|-18.7382575,-39.8609988|BR-101, km 69, 531 (Centro Emp. Damiani), São Mateus/ES
XPT-LMT-92 XPT-LMT-92-EX|-16.417477,-54.6345772|Anel Viário Conrado Sales Brito, 55, Rondonópolis/MT
XPT-LPR-86|-24.2654082,-49.7315701|Av. Paulo da Cruz Pimentel, 1342, Jaguariaíva/PR
XPT-LRJ-76|-22.8005286,-43.3394048|Av. Arthur Antônio Sendas, 1759, São João de Meriti/RJ
XPT-LRJ-79|-22.9900347,-43.549462|Estr. da Ilha, 2533, Guaratiba, Rio de Janeiro/RJ
XPT-LRJ-88|-22.928762,-43.397903|Estr. do Outeiro Santo, 1746, Rio de Janeiro/RJ
XPT-LSP-98|-23.6169538,-45.3967775|R. Horácio Valério Santos, 426, Caraguatatuba/SP
`.trim().split('\n').flatMap(l => { const [s, c, end] = l.split('|'), [lat, lng] = c.split(',').map(Number); return s.split(' ').map(k => [k, { lat, lng, end }]); }));
