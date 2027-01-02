# python direction.py && node pdf.cjs "../Guide direction.pdf"
from commun import *
side=lambda a,b: f'<div class="side"><div>{a}</div>{b}</div>'
rows=lambda *r: '<table>'+''.join(f'<tr><td>{a}</td><td>{b}</td></tr>' for a,b in r)+'</table>'
T=[('Se connecter','Mot de passe, puis un code à 6 chiffres.'),
('Commencer sa journée','Ce que l\'agence doit faire aujourd\'hui.'),
('Répondre aux demandes et les confier','Du site à la bonne personne.'),
('Noter les paiements','L\'acompte, le solde, un remboursement.'),
('Verser les commissions','Combien, à qui, et quand.'),
('Lire les rapports','Vendu, encaissé, à encaisser.'),
('Gérer les accès','Ajouter, aider, couper un accès.'),
('Régler l\'agence','Banque, emails, agences, produits, import.'),
('Protéger les données des clients','Demandes des clients, registre, journal.'),
('Tenir le site à jour','Voyages, destinations, articles.'),
('Votre routine, et vos questions','Chaque jour, chaque semaine, chaque mois.')]
H=start('Guide de la direction','Guide de<br>la direction','Ce que vous seuls pouvez faire : confier les clients, noter l\'argent, verser les commissions et gérer les accès.',T)
H+=page(1,T[0][0],'Le CRM s\'ouvre dans votre navigateur, sur ordinateur, tablette ou téléphone. Le site public se modifie au même endroit.',
'<div class="two"><div><h3>La première fois</h3>'+steps('Ouvrez l\'email d\'invitation et cliquez sur le lien.','Choisissez un mot de passe d\'au moins 12 caractères.','Allez sur <strong>globaleexploretours.com/admin</strong> et connectez-vous.')+'</div>'+shot('login',(),'login')+'</div>',
'<h3>Un code confirme que c\'est vous</h3><p>Vous voyez tous les clients et tous les chiffres. La double vérification est donc obligatoire, au plus tard 7 jours après votre première connexion. Choisissez <strong>une application</strong> sur votre téléphone, le plus sûr, ou <strong>un code reçu par email</strong>, sans rien installer : tapez les 6 chiffres reçus, ils marchent 10 minutes. « Mon profil » permet de changer de façon.</p><h3>Avec l\'application</h3>',
steps('Installez une application de codes sur votre téléphone : Google Authenticator ou Microsoft Authenticator.','Scannez le QR code que le CRM affiche, puis tapez le code à 6 chiffres.','Gardez les <strong>codes de secours</strong> hors du téléphone. Chacun marche une fois, si vous perdez votre appareil.'),
note('Après 8 heures sans activité, le CRM se ferme tout seul. Reconnectez-vous, rien n\'est perdu.'))
H+=page(2,T[1][0],'« Vue d\'ensemble » s\'ouvre en premier. Les quatre nombres du haut comptent toute l\'agence.',
shot('d-accueil',((53.3,13.1),(75.5,28),(40.6,42.6),(64.6,60),(20,2.6))),
steps('<strong>Demandes et messages</strong> venus du site, pas encore traités.','<strong>Mon travail.</strong> Changez ce choix pour voir ce que doit faire une autre personne, ou toute l\'équipe.','<strong>Demandes sans relance.</strong> Personne n\'a prévu de les rappeler. « Planifier » les montre.','<strong>Prochains départs.</strong> À droite, ce qui manque : un solde, un voyageur, un passeport.','<strong>La cloche</strong> : relances, messages, rapports demandés par un apporteur.'),
'<h3>Confier une tâche</h3><p>Cliquez sur « + Tâche », écrivez-la, puis choisissez la date et la personne. Elle la trouve sur sa page d\'accueil, avec votre nom.</p>')
H+=page(3,T[2][0],'Chaque demande du site arrive ici en quelques secondes. Le client a déjà reçu un accusé de réception.',
'<div class="compact">'+shot('d-demandes',((37.4,26),(78.6,30.8),(74.3,39.3),(64.9,64.6)),mm=78)+'</div>',
steps('<strong>La demande.</strong> Un point rouge veut dire « pas encore traitée ».','<strong>Répondre ou appeler.</strong>','<strong>L\'étape</strong> change ici, ou toute seule quand vous notez un échange.','<strong>La fiche du client</strong>, pour préparer un devis ou la confier.'),
side('<h3>Confier un client à un apporteur</h3>'+steps('Ouvrez sa fiche, puis descendez à <strong>Coordonnées</strong>.','À la ligne « Apporteur », cliquez sur <strong>Choisir</strong>.','Choisissez la personne et enregistrez.')+'<p>Sans apporteur, seule la direction voit le client.</p>',shot('d-attribuer'))+
note('Devis et suivi du client : suivez les chapitres 4 à 7 du guide de l\'apporteur. Les écrans sont les mêmes.'))
H+=page(4,T[3][0],'Seule la direction note l\'argent reçu. C\'est ce qui confirme un voyage et rend une commission due.',
shot('d-dossier',((39.4,30.8),(72.5,78.8),(56.5,95.8))),
steps('<strong>La prochaine étape</strong> dit si l\'on attend un paiement.','<strong>Noter un paiement</strong>, dès que l\'argent est sur le compte.','<strong>Corriger</strong> si vous vous êtes trompé de montant ou de date.'),
side('<p>Le CRM annonce ce que le paiement va changer avant que vous enregistriez. Quand l\'acompte est reçu et les voyageurs complets, le dossier passe à « Confirmé ». Quand tout est payé, à « Soldé ».</p><h3>Si le voyage est annulé</h3><p>« Annuler le voyage » demande la raison et la somme à rendre. Faites le virement, puis notez le remboursement.</p>',shot('d-paiement')))
H+=page(5,T[4][0],'Une commission est due quand le client a tout payé, pas avant. Le taux est de 10 % du prix de vente.',
shot('d-apporteurs',((36.7,12.7),(55.2,12.7),(93.4,39.6)),mm=62),
steps('<strong>À verser maintenant.</strong> Ces clients ont tout payé.','<strong>À venir.</strong> Le voyage est vendu, il reste un solde.','<strong>Verser</strong> ouvre le détail, voyage par voyage.'),
side('<h3>Verser</h3>'+steps('Faites le virement depuis votre banque. <strong>Le CRM n\'envoie pas d\'argent.</strong>','Cliquez sur « Verser » et vérifiez la liste.','Notez la date et le numéro de facture.')+'<h3>Changer un taux</h3><p>Le nouveau taux sert aux prochains voyages. Ceux déjà vendus gardent l\'ancien.</p>',shot('d-verser')))
H+=page(6,T[5][0],'Choisissez une période. Tout le reste de la page la suit, sauf « à encaisser », qui montre aujourd\'hui.',
shot('d-rapports',((29.3,18.8),(55.6,18.8),(89.6,18.8),(41.2,75.8))),
steps('<strong>Vendu.</strong> Les voyages dont l\'acompte est reçu.','<strong>Encaissé.</strong> L\'argent arrivé sur la période, remboursements déduits.','<strong>Reste à encaisser.</strong> Ce que les clients doivent encore.','<strong>D\'où viennent les ventes</strong> : par destination, source, apporteur, pays ou agence.'),
'<h3>Sortir les chiffres</h3><p>« Exporter » prépare un fichier Excel : ventes, paiements, commissions et demandes, une feuille par sujet. Il contient des données de clients, et le journal note votre nom. Supprimez-le quand vous n\'en avez plus besoin.</p>',
note('Un apporteur voit la même page sans montants. S\'il demande un rapport complet, la cloche vous le dit.'))
H+=page(7,T[6][0],'Dans Réglages, puis « Équipe et accès ». Trois rôles, et chacun ne voit que ce qu\'il lui faut.',
'<div class="compact">'+shot('d-equipe',((78,12.3),(44.5,40.2)),mm=62)+'</div>',
steps('<strong>Ajouter une personne.</strong> Elle reçoit un lien pour choisir son mot de passe. Il marche 7 jours.','<strong>Une personne.</strong> Cliquez sur son nom pour l\'aider ou couper son accès.'),
rows(('Direction','Tout le CRM et le site, avec les chiffres.'),('Administrateur technique','La même chose, et les sauvegardes.'),('Apporteur','Ses clients et sa commission. Ne supprime aucun client.')),
side('<h3>Quelqu\'un part</h3><p>« Couper l\'accès » ferme tout de suite ses sessions. Ses clients et ses voyages restent dans le CRM.</p><h3>Téléphone ou ordinateur volé</h3><p>« Déconnecter » ferme ses sessions partout. Envoyez-lui ensuite un lien pour changer son mot de passe.</p>',shot('d-membre')))
H+=page(8,T[7][0],'Tout est dans Réglages. Une étiquette orange montre ce qui reste à faire.',
'<div class="compact">'+shot('d-reglages')+'</div>',
rows(('Compte bancaire','À remplir en premier : sans lui, vos devis partent sans IBAN. Gardez votre RIB sous les yeux.'),
('Modèles d\'emails','Le texte de chaque email. Un seul part tout seul, l\'accusé de réception. Les autres attendent votre clic. Ajoutez le lien de vos avis Google.'),
('Agences partenaires','Dans le menu. Les agences qui organisent sur place, ou qui vous envoient des clients. Reliez-les ensuite à un voyage.'),
('Produits','Dans le menu. Assurance, transfert ou visite, avec leur prix. Ils s\'ajoutent à un devis en un clic.')),
'<h3>Reprendre vos anciens clients</h3><p>Dans Prospects &amp; clients, « Importer un fichier » lit un fichier Excel ou CSV, jusqu\'à 5 000 lignes. Le CRM reconnaît les colonnes, repère les doublons et montre les erreurs avant d\'enregistrer.</p>')
H+=page(9,T[8][0],'La loi donne à chaque personne un droit sur ses données. Vous avez un mois pour répondre.',
side('<h3>Un client vous écrit</h3>'+steps('Vérifiez que c\'est bien cette personne.','Ouvrez sa fiche, cliquez sur <strong>•••</strong>, puis « Données personnelles ».','Choisissez ce qu\'elle demande. Le CRM prépare la réponse et garde ce que la loi oblige à garder.'),shot('d-rgpd')),
'<h3>Ce qui s\'efface</h3>'+rows(('Passeports','Tout seuls, 6 mois après le retour, ou 6 mois sans voyage vendu.'),('Prospects et clients','La cloche vous prévient quand la durée est passée. Vous décidez.'),('Durées','Dans Réglages, Données personnelles.')),
'<h3>Registre et journal</h3><p>Le <strong>registre</strong> est le document à montrer à la CNIL si elle le demande. Complétez le pays et la date d\'accord de chaque prestataire, puis téléchargez-le.</p><p style="margin-top:2.5mm">Le <strong>journal</strong> dit qui a fait quoi, 12 mois en arrière. Personne ne peut le modifier. Trop de passeports ouverts ou de suppressions en une heure : vous recevez un email.</p>')
H+=page(10,T[9][0],'Dans Réglages, sous « Site web public ». Un enregistrement se voit sur le site tout de suite.',
rows(('Voyages','Programme, prix, photos et questions. Masquez un voyage au lieu de le supprimer : il reste prêt à revenir.'),
('Régions et destinations','Les pages qui présentent un pays. Elles rassemblent vos voyages.'),
('Expériences','Les envies de voyage : aventure, famille, lune de miel.'),
('Blog','Un article part tout seul chaque jour à 7 h. « Planning » montre les sujets à venir, et vous pouvez en ajouter.'),
('Témoignages','Seulement de vrais avis de clients.')),
'<h3>Modifier une page</h3>'+steps('Ouvrez la page dans la liste.','Changez le texte en français, puis en anglais et en espagnol. Une langue oubliée se voit sur le site.','Enregistrez, puis cliquez sur « Voir le site » pour vérifier.'),
note('<strong>Photos.</strong> N\'utilisez que des photos à vous, ou dont vous avez la licence.'),
'<h3>La newsletter</h3><p>Les inscrits du site sont dans <strong>Abonnés</strong>, dans le menu. Le CRM garde les adresses confirmées, mais n\'envoie pas de newsletter. Exportez la liste vers votre outil d\'envoi.</p>')
H+=page(11,T[10][0],'Dix minutes par jour suffisent pour que rien ne se perde.',
'<div class="three"><div><h3 style="margin-top:0">Chaque jour</h3><ul><li>Répondre aux demandes et aux messages</li><li>Confier les nouveaux clients</li><li>Noter les paiements reçus</li></ul></div><div><h3 style="margin-top:0">Chaque semaine</h3><ul><li>Ouvrir « Sans relance »</li><li>Regarder les prochains départs</li><li>Rappeler les soldes en retard</li></ul></div><div><h3 style="margin-top:0">Chaque mois</h3><ul><li>Verser les commissions</li><li>Lire le rapport du mois</li><li>Vérifier la liste des accès</li></ul></div></div>',
'<h3>Vos questions</h3><dl style="margin-top:3mm"><div><dt>J\'ai supprimé un client par erreur.</dt><dd>« Archiver » se défait dans l\'onglet Archivés. Après une suppression définitive, seul l\'administrateur technique peut le reprendre d\'une sauvegarde.</dd></div><div><dt>Puis-je changer le prix d\'un voyage vendu ?</dt><dd>Oui, avec « Modifier » dans le dossier. L\'ancien prix reste dans l\'historique.</dd></div><div><dt>J\'ai perdu mon téléphone.</dt><dd>Utilisez un code de secours. Sinon, un autre membre de la direction réinitialise votre double vérification.</dd></div><div><dt>Un client a payé deux fois.</dt><dd>Notez les deux paiements. Le dossier montre la somme en trop.</dd></div><div><dt>Le CRM peut-il faire une facture ?</dt><dd>Pas encore. Les factures, les prix d\'achat et les marges viendront avec la phase 2.</dd></div><div><dt>Le CRM ne répond pas.</dt><dd>Attendez une minute et rechargez la page. Les demandes du site ne sont pas perdues. Si cela dure, prévenez l\'administrateur technique.</dd></div></dl>',
note('<strong>Trois choses à ne pas faire :</strong> partager un compte, envoyer un passeport par WhatsApp, garder un export sur un ordinateur partagé.'))
save(H)
