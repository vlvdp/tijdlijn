#!/usr/bin/env python3
# Kaartlaag "rijken" voor de wereldkaart: rijken en staten door de tijd, als vlakken.
#
# Bron
#   André Ourednik e.a., historical-basemaps ("Historical boundaries of world countries and
#   cultural regions"), GitHub aourednik/historical-basemaps, licentie GPL-3.0.
#   Lijst:     https://api.github.com/repos/aourednik/historical-basemaps/contents/geojson
#   Bestanden: https://raw.githubusercontent.com/aourednik/historical-basemaps/master/geojson/world_<jaar>.geojson
#              (world_bc500.geojson = 500 v.Chr., world_1492.geojson = 1492; CRS84, graden)
#   Ophalen:   for f in <lijst>; do curl -A "timeline-client" -O <raw-URL>/$f; done   in  <data-map>/bron/
#
# Gebruik:
#   python -I rijken.py [data-map] [uitvoermap] [--kaarten]
#   data-map bevat  bron/world_*.geojson ; met --kaarten komen er controlekaarten (PNG) in de data-map.
#
# Uitvoer: <jaar>.json per tijdstap (array van staten {n, o?, c, a, p}) en index.json.
#   p = buitenringen als platte arrays [lon, lat, lon, lat, ...], 1 decimaal, gesloten
#       (laatste punt = eerste punt). Gaten (binnenringen) vervallen.

import glob
import json
import os
import re
import sys

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
DATA = ARGS[0] if len(ARGS) > 0 else (
    "/private/tmp/claude-501/-Users-vincent-Timeline/2b9ecdbc-c6e1-4386-b2f8-76349cc6300c/scratchpad/data/rijken")
UIT = ARGS[1] if len(ARGS) > 1 else "/Users/vincent/Timeline/content/wereld/rijken"
KAARTEN = "--kaarten" in sys.argv

VROEGST = -3000     # oudere bestanden (4000 v.Chr. en eerder) vervallen
TOLERANTIE = 0.15   # graden, Douglas-Peucker
MIN_OPP = 0.5       # vierkante graden: kleinere polygonen vervallen
NAAM_OPP = 15.0     # vanaf deze oppervlakte hoort een naam in de vertaaltabel
WEG = {"Antarctica"}   # geen rijk of staat; zou als groot vlak onderaan de kaart staan

# Nederlandse namen. Wat hier niet staat, blijft in de weergave Engels.
NAMEN = {
    "Abbasid Caliphate": "Abbasidische Kalifaat",
    "Abenaki / Abénaquis": "Abenaki",
    "Aboriginal tribes": "Aboriginalstammen",
    "Abyssinia": "Abessinië",
    "Achaemenid Empire": "Achaemenidische Rijk",
    "Adal": "Adal",
    "Adena Culture": "Adenacultuur",
    "Afanasevo": "Afanasjevocultuur",
    "Afghanistan": "Afghanistan",
    "Aghlabid Emirate": "Emiraat van de Aghlabiden",
    "Ahmadnagar": "Ahmadnagar",
    "Ahtna Nenn’": "Ahtna",
    "Ainu": "Ainu",
    "Ainus": "Ainu",
    "Air": "Aïr",
    "Alans": "Alanen",
    "Algeria": "Algerije",
    "Algeria (FR)": "Algerije (Frans)",
    "Algeria (France)": "Algerije (Frans)",
    "Algiers": "Algiers",
    "Algonquin": "Algonkin",
    "Almohad Caliphate": "Kalifaat van de Almohaden",
    "Almoravid dynasty": "Almoraviden",
    "Alwa": "Alwa",
    "Amazon hunter-gatherers": "Jager-verzamelaars van de Amazone",
    "Anasazi": "Anasazi",
    "Anatolian tribes": "Anatolische stammen",
    "Andean hunter-gatherers": "Jager-verzamelaars van de Andes",
    "Andean states and chiefdoms": "Staten en stamhoofdschappen in de Andes",
    "Andronovo": "Andronovocultuur",
    "Angevin Empire": "Angevijnse Rijk",
    "Anglo-Egyptian Sudan": "Anglo-Egyptisch Soedan",
    "Angola": "Angola",
    "Angola (Portugal)": "Angola (Portugees)",
    "Annam": "Annam",
    "Apache": "Apache",
    "Apsaalooké (Crow)": "Crow",
    "Arabia": "Arabië",
    "Arabia (Nejd)": "Arabië (Nadjd)",
    "Arabian pastoral nomads": "Arabische herdersnomaden",
    "Arabs": "Arabieren",
    "Aragón": "Aragon",
    "Arameans": "Arameeërs",
    "Arapaho": "Arapaho",
    "Archaic Amerindian hunter-gatherers": "Archaïsche indiaanse jager-verzamelaars",
    "Arctic marine mammal hunters": "Arctische jagers op zeezoogdieren",
    "Argentina": "Argentinië",
    "Armenia": "Armenië",
    "Assam": "Assam",
    "Assiniboin": "Assiniboine",
    "Assiniboine": "Assiniboine",
    "Assyria": "Assyrië",
    "Astrakhan Khanate": "Kanaat Astrachan",
    "Athabascan": "Athabasken",
    "Athabaskan": "Athabasken",
    "Atropatene": "Atropatene",
    "Australia": "Australië",
    "Australian aboriginal hunter-gatherers": "Australische Aboriginals (jager-verzamelaars)",
    "Austria Hungary": "Oostenrijk-Hongarije",
    "Austrian Empire": "Keizerrijk Oostenrijk",
    "Austro-Asiatic rice cultures": "Austroaziatische rijstculturen",
    "Austro-Hungarian Empire": "Oostenrijk-Hongarije",
    "Austronesians": "Austronesiërs",
    "Ava": "Ava",
    "Avars": "Avaren",
    "Axum": "Aksum",
    "Aymara": "Aymara",
    "Aymara kingdoms": "Aymara-koninkrijken",
    "Ayoreo": "Ayoreo",
    "Ayutthaya": "Ayutthaya",
    "Azandes": "Azande",
    "Aztec Empire": "Azteekse Rijk",
    "Aónikenk (Tehuelche)": "Tehuelche",
    "Bactria": "Bactrië",
    "Bagan": "Pagan",
    "Balhae": "Balhae",
    "Baltic tribes": "Baltische stammen",
    "Balts": "Balten",
    "Bantu": "Bantoe",
    "Bantu peoples": "Bantoevolken",
    "Bashkirs": "Basjkieren",
    "Bavaria": "Beieren",
    "Beaker": "Klokbekercultuur",
    "Bedouins": "Bedoeïenen",
    "Beja people": "Beja",
    "Belgian Congo": "Belgisch-Congo",
    "Bengal": "Bengalen",
    "Berar": "Berar",
    "Berber Tribes": "Berberstammen",
    "Berbers": "Berbers",
    "Blue Horde": "Blauwe Horde",
    "Bokhara Khanate": "Kanaat Buchara",
    "Bolivia": "Bolivia",
    "Botswana": "Botswana",
    "Brazil": "Brazilië",
    "British American colonies": "Britse koloniën in Amerika",
    "British East Africa": "Brits-Oost-Afrika",
    "British East India Company": "Britse Oost-Indische Compagnie",
    "British Guiana": "Brits-Guiana",
    "British Protectorate": "Brits protectoraat",
    "British Raj": "Brits-Indië",
    "British Somaliland": "Brits-Somaliland",
    "Bukara Khanate": "Kanaat Buchara",
    "Bulgar Khanate": "Bulgaarse kanaat",
    "Bulgaria": "Bulgarije",
    "Bulgars": "Bulgaren",
    "Bundelkhand": "Bundelkhand",
    "Burkina Faso": "Burkina Faso",
    "Burma": "Birma",
    "Burmese": "Birmanen",
    "Burmese kingdoms": "Birmaanse koninkrijken",
    "Burundi": "Burundi",
    "Buwayhid Emirates": "Emiraten van de Boejiden",
    "Buyid Emirate": "Emiraat van de Boejiden",
    "Buyid dynasty": "Boejiden",
    "Byelarus": "Wit-Rusland",
    "Byzantine Empire": "Byzantijnse Rijk",
    "Caddo": "Caddo",
    "Caliphate of Córdoba": "Kalifaat Córdoba",
    "Cambodia": "Cambodja",
    "Cameroon": "Kameroen",
    "Canada": "Canada",
    "Cape Colony": "Kaapkolonie",
    "Cappadocia": "Cappadocië",
    "Caribbean hunter-gatherers": "Caribische jager-verzamelaars",
    "Carolingian Empire": "Karolingische Rijk",
    "Carthaginian Empire": "Carthaagse Rijk",
    "Castile": "Castilië",
    "Castille": "Castilië",
    "Catacomb culture": "Catacombencultuur",
    "Caucasian Alans": "Kaukasische Alanen",
    "Celtiberians": "Keltiberiërs",
    "Celts": "Kelten",
    "Central African Republic": "Centraal-Afrikaanse Republiek",
    "Chad": "Tsjaad",
    "Chagatai Khanate": "Kanaat van Chagatai",
    "Chalukya Empire": "Chalukya-rijk",
    "Chalukyas": "Chalukya's",
    "Charrúa": "Charrúa",
    "Chen-La": "Chenla",
    "Chernoles culture": "Tsjornoliscultuur",
    "Cherokee": "Cherokee",
    "Cheyenne": "Cheyenne",
    "Chile": "Chili",
    "China": "China",
    "Chinese Warlords": "Chinese krijgsheren",
    "Chinese warlords": "Chinese krijgsheren",
    "Chiquitano": "Chiquitano",
    "Chiricahua Apache": "Chiricahua-Apache",
    "Chola": "Chola",
    "Chola Empire": "Chola-rijk",
    "Cholas": "Chola's",
    "Chorrera": "Chorreracultuur",
    "Chukchi": "Tsjoektsjen",
    "Ciboney": "Ciboney",
    "Cimerians": "Cimmeriërs",
    "Coahuiltecan": "Coahuilteken",
    "Colombia": "Colombia",
    "Comanche": "Comanche",
    "Congo": "Congo",
    "Congo (France)": "Congo (Frans)",
    "Cree": "Cree",
    "Crimean Khanate": "Kanaat van de Krim",
    "Crow": "Crow",
    "Cuman Khanates": "Koemaanse kanaten",
    "Cuman-Kipchak confederation": "Koemaans-Kiptsjaakse confederatie",
    "Cushites": "Koesjieten",
    "Cyraneica (UK Lybia)": "Cyrenaica (Brits bestuur)",
    "Czechoslovakia": "Tsjecho-Slowakije",
    "Dacians": "Daciërs",
    "Danube Bulgars": "Donau-Bulgaren",
    "Darfur": "Darfur",
    "Dehcho Dene": "Dehcho Dene",
    "Delaware": "Delaware (Lenape)",
    "Dena'ina Ełnena": "Dena'ina",
    "Dene Tha'": "Dene Tha'",
    "Denendeh (Dënësųłinë́ Nëné)": "Chipewyan (Dënësųłinë́)",
    "Denmark": "Denemarken",
    "Denmark-Norway": "Denemarken-Noorwegen",
    "Desert hunter-gatherers": "Jager-verzamelaars van de woestijn",
    "Diaguita": "Diaguita",
    "Dominion of Newfoundland": "Dominion Newfoundland",
    "Donghu tribes": "Donghu-stammen",
    "Dorset": "Dorsetcultuur",
    "Dravidians": "Dravidiërs",
    "Dutch Brazil": "Nederlands-Brazilië",
    "Dutch East Indies": "Nederlands-Indië",
    "Dutch Guinea": "Nederlands-Guinea",
    "Dënéndeh": "Dene",
    "East Francia": "Oost-Frankische Rijk",
    "Eastern North American hunter-gatherers": "Jager-verzamelaars van oostelijk Noord-Amerika",
    "Eastern Roman Empire": "Oost-Romeinse Rijk",
    "Eastern Shoshone": "Oostelijke Shoshone",
    "Ecuador": "Ecuador",
    "Eeyou Istchee": "Eeyou Istchee (Cree)",
    "Egypt": "Egypte",
    "Elam": "Elam",
    "Emberá/Eperara/Épera": "Emberá",
    "Emirate of Córdoba": "Emiraat Córdoba",
    "Emirate of the White Sheep Turks": "Emiraat van de Witte Schapen (Ak Koyunlu)",
    "Empire of Alexander": "Rijk van Alexander de Grote",
    "Empire of Ghana": "Ghanarijk",
    "Empire of Japan": "Japanse Keizerrijk",
    "Enets": "Enetsen",
    "England": "Engeland",
    "England and Ireland": "Engeland en Ierland",
    "English territory": "Engels gebied",
    "Ethiopia": "Ethiopië",
    "Ethiopia (Italy)": "Ethiopië (Italiaans)",
    "Ethiopian Highland Peoples": "Volken van het Ethiopisch Hoogland",
    "Ethiopian highland farmers": "Boeren van het Ethiopisch Hoogland",
    "Eyaq": "Eyak",
    "Far Eastern SSR": "Verre-Oostelijke Republiek",
    "Fatimid Caliphate": "Kalifaat van de Fatimiden",
    "Fezzan (Frech Lybia)": "Fezzan (Frans bestuur)",
    "Finland": "Finland",
    "Finno-Ugric taiga hunter-gatherers": "Fins-Oegrische jager-verzamelaars van de taiga",
    "Finns": "Finnen",
    "Florida": "Florida",
    "Florida (Spain)": "Florida (Spaans)",
    "France": "Frankrijk",
    "Frankish Kingdom": "Frankische Rijk",
    "Franks": "Franken",
    "French Cameroons": "Frans-Kameroen",
    "French Equatorial Africa": "Frans-Equatoriaal-Afrika",
    "French Indo-China": "Frans-Indochina",
    "French Indochina": "Frans-Indochina",
    "French West Africa": "Frans-West-Afrika",
    "Fulani Empire": "Fulbe-rijk",
    "Funan": "Funan",
    "Funj": "Funj",
    "Gabon": "Gabon",
    "German E. Africa (Tanganyika)": "Duits-Oost-Afrika (Tanganyika)",
    "German Empire": "Duitse Keizerrijk",
    "German South-West Africa": "Duits-Zuidwest-Afrika",
    "Germanic tribes": "Germaanse stammen",
    "Germany": "Duitsland",
    "Ghana": "Ghana",
    "Ghaznavid Emirate": "Rijk van de Ghaznaviden",
    "Gojoseon": "Gojoseon",
    "Golconda": "Golkonda",
    "Gold Coast": "Goudkust",
    "Golden Horde": "Gouden Horde",
    "Golkonda": "Golkonda",
    "Gondwana": "Gondwana",
    "Goryeo": "Goryeo",
    "Grand Duchy of Finland": "Grootvorstendom Finland",
    "Grand Duchy of Moscow": "Grootvorstendom Moskou",
    "Great Khanate": "Grootkanaat (Yuan)",
    "Great Moravia": "Groot-Moravische Rijk",
    "Great Zimbabwe": "Groot-Zimbabwe",
    "Greek city-states": "Griekse stadstaten",
    "Greenland": "Groenland",
    "Guiana": "Guyana",
    "Guinea": "Guinee",
    "Gupta Empire": "Gupta-rijk",
    "Gurjara Pratihara": "Gurjara-Pratihara",
    "Guyana": "Guyana",
    "Gwich'in Nành": "Gwich'in",
    "Gwitch'in Settlement Region": "Gwich'in",
    "Göktürks": "Göktürken",
    "Günün a atük (Günün a küna)": "Noordelijke Tehuelche (Günün a küna)",
    "Hadramaut": "Hadramaut",
    "Hafsid Caliphate": "Kalifaat van de Hafsiden",
    "Hallstatt culture": "Hallstattcultuur",
    "Han": "Han",
    "Han Empire": "Han-dynastie",
    "Han Zhao": "Han Zhao",
    "Harapunchai": "Haripunjaya",
    "Haripunjaya": "Haripunjaya",
    "Hausa States": "Hausastaten",
    "Hejaz": "Hidjaz",
    "Himyarite Kingdom": "Himjaritische Rijk",
    "Hindu Shahis": "Hindoe-Shahi's",
    "Hindu kingdoms": "Hindoekoninkrijken",
    "Hindu kingdoms and republics": "Hindoekoninkrijken en -republieken",
    "Hindu states": "Hindoestaten",
    "Hittites": "Hettieten",
    "Ho-de-no-sau-nee-ga (Haudenosaunee)": "Irokezen (Haudenosaunee)",
    "Holy Roman Empire": "Heilige Roomse Rijk",
    "Hopewell Culture": "Hopewellcultuur",
    "Hopi": "Hopi",
    "Huari Empire": "Wari-rijk",
    "Huarpe": "Huarpe",
    "Hungary": "Hongarije",
    "Hunnic Empire": "Rijk van de Hunnen",
    "Hunters-gatherers": "Jager-verzamelaars",
    "Huron": "Huron",
    "Iceland": "IJsland",
    "Icelandic Commonwealth": "IJslandse Vrijstaat",
    "Idrisid Caliphate": "Rijk van de Idrisiden",
    "Ifat": "Ifat",
    "Ilkhanate": "Il-kanaat",
    "Illinois": "Illinois",
    "Illyrians": "Illyriërs",
    "Imerina": "Imerina",
    "Imperial Hungary": "Koninklijk Hongarije (Habsburgs)",
    "Imperial Japan": "Keizerlijk Japan",
    "Imperial Japan (Fujiwara)": "Keizerlijk Japan (Fujiwara)",
    "Inca Empire": "Incarijk",
    "India": "India",
    "Indonesia": "Indonesië",
    "Indus valley civilization": "Indusbeschaving",
    "Innu": "Innu",
    "Inuit": "Inuit",
    "Inupiaq": "Iñupiat",
    "Inupiat": "Iñupiat",
    "Inuvialuit": "Inuvialuit",
    "Iran": "Iran",
    "Iranian pastoralists": "Iraanse herdersvolken",
    "Iraq": "Irak",
    "Iron Age megalith cultures": "Megalietculturen uit de ijzertijd",
    "Iroquois": "Irokezen",
    "Islamic and Hindu states": "Islamitische en hindoestaten",
    "Islamic city-states": "Islamitische stadstaten",
    "Islamic states": "Islamitische staten",
    "Italian Somaliland": "Italiaans-Somaliland",
    "Italy": "Italië",
    "Itelmen": "Itelmenen",
    "Ivory Coast": "Ivoorkust",
    "Japan": "Japan",
    "Japan (USA)": "Japan (Amerikaanse bezetting)",
    "Japan (Warring States)": "Japan (Sengoku-periode)",
    "Jicarilla Apache": "Jicarilla-Apache",
    "Jin": "Jin",
    "Jin Empire": "Jin-dynastie",
    "Jumanos": "Jumano",
    "Jōmon": "Jomoncultuur",
    "Kaarta": "Kaarta",
    "Kaingang": "Kaingang",
    "Kalinga": "Kalinga",
    "Kalmar Union": "Unie van Kalmar",
    "Kamerun": "Kameroen (Duits)",
    "Kanauj": "Kannauj",
    "Kanem": "Kanem",
    "Kanem-Bornu": "Kanem-Bornu",
    "Kara Khitai Khaganate": "Kara-Kitan",
    "Karasuk culture": "Karasoekcultuur",
    "Karelians": "Kareliërs",
    "Karkhanids": "Karachaniden",
    "Karluks": "Karloeken",
    "Kashmir and Ladakh": "Kasjmir en Ladakh",
    "Kaska Dena Kayeh": "Kaska Dena",
    "Kaskaskia": "Kaskaskia",
    "Kazakhstan": "Kazachstan",
    "Kazan Khanate": "Kanaat Kazan",
    "Kenya": "Kenia",
    "Khanate of Sibir": "Kanaat Sibir",
    "Khanate of the Golden Horde": "Gouden Horde",
    "Khanty": "Chanten",
    "Khazars": "Chazaren",
    "Khitans": "Kitan",
    "Khiva Khanate": "Kanaat Chiva",
    "Khmer Empire": "Khmer-rijk",
    "Khoisan": "Khoisan",
    "Khwarazmian dynasty": "Rijk van de Chorasmiden",
    "Kievan Rus": "Kievse Rijk",
    "Kiikaapoi (Kickapoo)": "Kickapoo",
    "Kimek-Kipchak khaganate": "Kimek-Kiptsjaakse kanaat",
    "Kingdom of Antigonus": "Rijk van Antigonos",
    "Kingdom of Brazil": "Koninkrijk Brazilië",
    "Kingdom of France": "Koninkrijk Frankrijk",
    "Kingdom of Hungary": "Koninkrijk Hongarije",
    "Kingdom of Italy": "Koninkrijk Italië",
    "Kingdom of Kapisa": "Koninkrijk Kapisa",
    "Kingdom of Norway": "Koninkrijk Noorwegen",
    "Kingdom of Pagan": "Koninkrijk Pagan",
    "Kingdom of Sind": "Koninkrijk Sindh",
    "Kingdom of Sukhotai": "Koninkrijk Sukhothai",
    "Kingdom of Syphax": "Rijk van Syphax",
    "Kiowa": "Kiowa",
    "Koguryo": "Koguryo",
    "Kokatha": "Kokatha",
    "Komi": "Komi",
    "Kong Empire": "Kong-rijk",
    "Korea": "Korea",
    "Koreans": "Koreanen",
    "Koryaks": "Korjaken",
    "Koyukon": "Koyukon",
    "Kryvichs": "Krivitsjen",
    "Ktunaxa ɁamakɁis": "Ktunaxa (Kootenai)",
    "Kurykans": "Koerykanen",
    "Kush": "Koesj",
    "Kushan Empire": "Kushanrijk",
    "Kushan Principalities": "Kushan-vorstendommen",
    "Kushites": "Koesjieten",
    "Kyivan Rus": "Kievse Rijk",
    "Kyrgyzstan": "Kirgizië",
    "K’asho Got’ine": "K'asho Got'ine (Dene)",
    "Lahore": "Lahore",
    "Laos": "Laos",
    "Laotian states": "Laotiaanse staten",
    "Late Jomon culture": "Late Jomoncultuur",
    "Laurel complex": "Laurelcomplex",
    "Lavo": "Lavo",
    "Liao": "Liao-dynastie",
    "Libya": "Libië",
    "Libya (IT)": "Libië (Italiaans)",
    "Lithuania": "Litouwen",
    "Lokono (Arawak)": "Arowakken (Lokono)",
    "Lombard principalities": "Longobardische vorstendommen",
    "Lozi": "Lozi",
    "Luba": "Luba",
    "Luisiana": "Louisiana",
    "Lunda": "Lunda",
    "Lusatian culture": "Lausitzcultuur",
    "M?ori": "Maori",
    "Madagascar": "Madagaskar",
    "Madagascar (France)": "Madagaskar (Frans)",
    "Magadha": "Magadha",
    "Magyars": "Magyaren",
    "Mahratta states": "Marathastaten",
    "Maitraka Kingdom": "Maitraka-rijk",
    "Maize farmers": "Maïsboeren",
    "Makkura": "Makuria",
    "Malagasy": "Malagassiërs",
    "Malay": "Maleiers",
    "Malaya": "Malakka (Brits Malaya)",
    "Malays": "Maleiers",
    "Malaysia": "Maleisië",
    "Malaysian Islamic states": "Maleise islamitische staten",
    "Mali": "Mali",
    "Mamluke Sultanate": "Sultanaat van de Mammelukken",
    "Manchu Empire": "Mantsjoerijk",
    "Manchuria": "Mantsjoerije",
    "Mandes": "Mande",
    "Manioc farmers": "Maniokboeren",
    "Maori": "Maori",
    "Maoris": "Maori",
    "Maratha Confederacy": "Maratharijk",
    "Mardu": "Mardu",
    "Mascat": "Masqat",
    "Mauretania": "Mauretanië",
    "Mauri": "Mauri (Moren)",
    "Mauritania": "Mauritanië",
    "Mauryan Empire": "Mauryarijk",
    "Maya chiefdoms and states": "Stamhoofdschappen en staten van de Maya",
    "Maya city-states": "Stadstaten van de Maya",
    "Maya states": "Mayastaten",
    "Mbya": "Mbya (Guaraní)",
    "Meroe": "Meroë",
    "Mescalero": "Mescalero-Apache",
    "Mescalero Apache": "Mescalero-Apache",
    "Mesoamerican city-states and chiefdoms": "Meso-Amerikaanse stadstaten en stamhoofdschappen",
    "Mesoamerican hunter-gatherers and maïze farmers": "Meso-Amerikaanse jager-verzamelaars en maïsboeren",
    "Mesopotamia (GB)": "Mesopotamië (Brits mandaat)",
    "Mexico": "Mexico",
    "Mexihcah (Triple Alliance)": "Azteekse Rijk (Driebond)",
    "Mi'kma'ki": "Mi'kmaq",
    "Michif Piyii (Métis)": "Métis",
    "Milograd culture": "Milogradcultuur",
    "Min-Yue": "Minyue",
    "Ming Chinese Empire": "Ming-dynastie",
    "Ming Empire": "Ming-dynastie",
    "Mississauga": "Mississauga",
    "Mogollon": "Mogolloncultuur",
    "Mon-Khmer": "Mon-Khmer",
    "Mongol Empire": "Mongoolse Rijk",
    "Mongolia": "Mongolië",
    "Mongols": "Mongolen",
    "Montagnais Innu": "Innu (Montagnais)",
    "Moqoit": "Mocoví",
    "Mordvinians": "Mordwienen",
    "Morocco": "Marokko",
    "Morocco (France)": "Marokko (Frans)",
    "Mossi States": "Mossistaten",
    "Mountain Métis": "Berg-Métis",
    "Mozambique": "Mozambique",
    "Mozambique (Portugal)": "Mozambique (Portugees)",
    "Mughal Empire": "Mogolrijk",
    "Multan": "Multan",
    "Muscat and Oman": "Masqat en Oman",
    "Mvskoke (Muscogee / Creek)": "Creek (Muscogee)",
    "Mwenemutapa": "Monomotapa",
    "Myaamia": "Miami",
    "Māori": "Maori",
    "N. European Bronze Age cultures": "Noord-Europese bronstijdculturen",
    "NWT Métis Nation": "Métis (Northwest Territories)",
    "Nabatean Kingdom": "Nabatese Rijk",
    "Namibia": "Namibië",
    "Nan Chao": "Nanzhao",
    "Nan-Yue": "Nanyue",
    "Nan-Zhao": "Nanzhao",
    "Naskapi Innu": "Naskapi",
    "Natchez": "Natchez",
    "Navajo": "Navajo",
    "Ndé Kónitsąąíí Gokíyaa (Lipan Apache)": "Lipan-Apache",
    "Nejd": "Nadjd",
    "Nenets": "Nenetsen",
    "Nepal": "Nepal",
    "Netherlands Indies": "Nederlands-Indië",
    "New South Wales": "Nieuw-Zuid-Wales",
    "New South Wales (UK)": "Nieuw-Zuid-Wales (Brits)",
    "New Zealand": "Nieuw-Zeeland",
    "Newe (Western Shoshone)": "Westelijke Shoshone",
    "Nganasan": "Nganasanen",
    "Niger": "Niger",
    "Nigeria": "Nigeria",
    "Niitsítpiis-stahkoii ᖹᐟᒧᐧᐨᑯᐧ ᓴᐦᖾᐟ (Blackfoot / Niitsítapi ᖹᐟᒧᐧᒣᑯ)": "Blackfoot",
    "Nitassinan (Innu)": "Innu (Nitassinan)",
    "Nizam's Dominions": "Hyderabad (gebied van de Nizam)",
    "Nogai Horde": "Nogai-horde",
    "Norsemen": "Noormannen",
    "Norte Chico": "Norte Chico-beschaving",
    "North American Pacific foraging, hunting and fishing peoples": "Verzamelaars, jagers en vissers aan de Noord-Amerikaanse westkust",
    "Northern Liang": "Noordelijke Liang",
    "Northern Paiute": "Noordelijke Paiute",
    "Northern Rhodesia": "Noord-Rhodesië",
    "Northern Territory (UK)": "Noordelijk Territorium (Brits)",
    "Northmen": "Noormannen",
    "Norway": "Noorwegen",
    "Novgorod": "Novgorod",
    "Numidia": "Numidië",
    "Numu (Northern Paiute)": "Noordelijke Paiute",
    "NunatuKavut": "NunatuKavut (Inuit)",
    "Nunavik": "Nunavik (Inuit)",
    "Nuwuvi (Southern Paiute)": "Zuidelijke Paiute",
    "Núu-agha-tʉvʉ-pʉ̱ (Ute)": "Ute",
    "Nʉmʉnʉʉ (Comanche)": "Comanche",
    "O-ga-xpa Ma-zhoⁿ (O-ga-xpa)": "Quapaw",
    "Oghuz": "Ogoezen",
    "Oghuz Turks": "Ogoezen",
    "Oirat Confederation": "Confederatie van de Oirat-Mongolen",
    "Oman": "Oman",
    "Oman (British Raj)": "Oman (Brits)",
    "Omàmìwininìwag (Algonquin)": "Algonkin",
    "Oromo": "Oromo",
    "Osage": "Osage",
    "Ostrogoths": "Ostrogoten",
    "Other Rus Principalities": "Overige Russische vorstendommen",
    "Ottoman Empire": "Osmaanse Rijk",
    "Ottoman Sultanate": "Osmaanse Rijk",
    "Oxus": "Oxusbeschaving",
    "Oyo": "Oyo",
    "Očhéthi Šakówiŋ": "Sioux (Očhéthi Šakówiŋ)",
    "Pagan": "Pagan",
    "Pakistan": "Pakistan",
    "Palas": "Pala-rijk",
    "Paleo-Koreans": "Paleo-Koreanen",
    "Paleo-Siberian hunter-gatherers": "Paleo-Siberische jager-verzamelaars",
    "Pallavas": "Pallava's",
    "Pampas cultures": "Pampaculturen",
    "Papua New Guinea": "Papoea-Nieuw-Guinea",
    "Papuan": "Papoea's",
    "Papuan neolithic farmers": "Neolithische boeren van Nieuw-Guinea",
    "Papuans": "Papoea's",
    "Paraguay": "Paraguay",
    "Parhae": "Balhae",
    "Parthia": "Parthië",
    "Parthian Empire": "Parthische Rijk",
    "Patagonian shellfish and marine mammal hunters": "Patagonische schelpdierverzamelaars en zeezoogdierjagers",
    "Peoria": "Peoria",
    "Permians": "Permjaken",
    "Persia": "Perzië",
    "Peru": "Peru",
    "Philippines": "Filipijnen",
    "Phrygians": "Phrygiërs",
    "Plain bison hunters": "Bizonjagers van de prairie",
    "Plateau fichers and hunter gatherers": "Vissers en jager-verzamelaars van het Plateau",
    "Point Peninsula": "Point Peninsula-complex",
    "Poland": "Polen",
    "Poland-Lithuania": "Polen-Litouwen",
    "Polish–Lithuanian Commonwealth": "Pools-Litouwse Gemenebest",
    "Pomo": "Pomo",
    "Portuguese Brazil": "Portugees Brazilië",
    "Portuguese East Africa": "Portugees-Oost-Afrika",
    "Post-Ming Warlords": "Krijgsheren na de Ming",
    "Pratiharas": "Pratihara's",
    "Principality of Galicia-Volhynia": "Vorstendom Galicië-Wolynië",
    "Principality of Novgorod": "Vorstendom Novgorod",
    "Principality of Vladimir-Suzdal": "Vorstendom Vladimir-Soezdal",
    "Proto-Altaic pastoralists": "Proto-Altaïsche herdersvolken",
    "Proto-Scythian culture": "Proto-Scythische cultuur",
    "Proto-Slavs": "Proto-Slaven",
    "Proto-Thai cultures": "Proto-Thaise culturen",
    "Proto-Tibetan cultures": "Proto-Tibetaanse culturen",
    "Prussia": "Pruisen",
    "Prussians": "Pruisen (Baltisch volk)",
    "Ptolemaic Kingdom": "Ptolemeïsche Rijk",
    "Pueblos": "Pueblovolken",
    "Puri": "Puri",
    "Pâri (Pawnee)": "Pawnee",
    "Qataban": "Qataban",
    "Qin": "Qin",
    "Qing Empire": "Qing-dynastie",
    "Quazaq Khanate": "Kazachse kanaat",
    "Quebec": "Quebec",
    "Quechua": "Quechua",
    "Queensland (UK)": "Queensland (Brits)",
    "Rajastan": "Rajasthan",
    "Rajput Clans and Small States": "Rajput-clans en kleine staten",
    "Rajput kingdoms": "Rajput-koninkrijken",
    "Rajputana": "Rajputana",
    "Rajputs": "Rajputs",
    "Rashtrakuta": "Rashtrakuta-rijk",
    "Rashtrakuta state": "Rashtrakuta-rijk",
    "Rattanakosin Kingdom": "Koninkrijk Rattanakosin (Siam)",
    "Republic of Turkey": "Republiek Turkije",
    "Rhodesia": "Rhodesië",
    "Roman Empire": "Romeinse Rijk",
    "Roman Republic": "Romeinse Republiek",
    "Romania": "Roemenië",
    "Rome": "Rome",
    "Rome (Constantinus)": "Romeinse Rijk (Constantijn)",
    "Rome (Diocletianus)": "Romeinse Rijk (Diocletianus)",
    "Rome (Galerius)": "Romeinse Rijk (Galerius)",
    "Rome (Maximian)": "Romeinse Rijk (Maximianus)",
    "Ruanruan": "Rouran",
    "Rupert's Land": "Rupertsland",
    "Rus' Khaganate": "Kanaat van de Roes",
    "Russia": "Rusland",
    "Russian Empire": "Russische Rijk",
    "Rwanda": "Rwanda",
    "Ryazan": "Rjazan",
    "Saami": "Sami",
    "Saces": "Saken",
    "Safavid Empire": "Safawidische Rijk",
    "Saffarids": "Saffariden",
    "Saharan Nomadic Tribes": "Nomadenstammen van de Sahara",
    "Saharan pastoral nomads": "Herdersnomaden van de Sahara",
    "Sahtu": "Sahtu (Dene)",
    "Sahtu Dene and Metis": "Sahtu Dene en Métis",
    "Sahtú Got’ine": "Sahtu (Dene)",
    "Saka Kingdom": "Rijk van de Saken",
    "Samanid Empire": "Rijk van de Samaniden",
    "Sami": "Sami",
    "Samis": "Sami",
    "Samoyèdes": "Samojeden",
    "Santee": "Santee (Dakota)",
    "Sarmates": "Sarmaten",
    "Sasanian Empire": "Sassanidische Rijk",
    "Sasanian dependencies": "Sassanidische vazalgebieden",
    "Satavahanihara": "Satavahana-rijk",
    "Saudi Arabia": "Saoedi-Arabië",
    "Sauk and Meskwaki": "Sauk en Meskwaki (Fox)",
    "Savanna hunter-gatherers": "Jager-verzamelaars van de savanne",
    "Scythians": "Scythen",
    "Secwepemcúl'ecw (Secwépemc)": "Secwépemc (Shuswap)",
    "Segu": "Ségou",
    "Seleucid Kingdom": "Seleucidische Rijk",
    "Seljuk Caliphate": "Seltsjoekenrijk",
    "Seljuk Empire": "Seltsjoekenrijk",
    "Semites": "Semieten",
    "Senas": "Sena-rijk",
    "Senegal": "Senegal",
    "Shan states": "Shan-staten",
    "Shawandasse Tula (Shawanwaki/Shawnee)": "Shawnee",
    "Shawnee": "Shawnee",
    "Shogun Japan (Kamakura)": "Japan (Kamakura-shogunaat)",
    "Shoshone-Bannock": "Shoshone-Bannock",
    "Shoshoni": "Shoshone",
    "Siam": "Siam",
    "Siberians": "Siberische volken",
    "Sikhs": "Sikhs",
    "Silla": "Silla",
    "Sind": "Sindh",
    "Sintashta": "Sintasjtacultuur",
    "Sixteen Kingdoms": "Zestien Koninkrijken",
    "Slavic tribes": "Slavische stammen",
    "Slavonic tribes": "Slavische stammen",
    "Sokoto Caliphate": "Kalifaat Sokoto",
    "Solankis": "Solanki's",
    "Somalia": "Somalië",
    "Song Empire": "Song-dynastie",
    "Songhai": "Songhairijk",
    "Soomra Emirate": "Emiraat van de Soomra's",
    "South Africa": "Zuid-Afrika",
    "South Australia (UK)": "Zuid-Australië (Brits)",
    "Southern Rhodesia": "Zuid-Rhodesië",
    "Southern Xiongnu": "Zuidelijke Xiongnu",
    "Spain": "Spanje",
    "Srivijaya Empire": "Srivijaya",
    "Subarctic forest hunter-gatherers": "Jager-verzamelaars van de subarctische wouden",
    "Sudan": "Soedan",
    "Sui Empire": "Sui-dynastie",
    "Sukhothai": "Sukhothai",
    "Sultanate of Delhi": "Sultanaat Delhi",
    "Sultanate of Utetera": "Sultanaat Utetera",
    "Sultanate of Zanzibar": "Sultanaat Zanzibar",
    "Sultinate of Zanzibar": "Sultanaat Zanzibar",
    "Suren Kingdom": "Rijk van de Suren (Indo-Parthen)",
    "Sweden": "Zweden",
    "Sweden–Norway": "Zweden-Noorwegen",
    "Swedes": "Zweden (volk)",
    "Swift Creek Culture": "Swift Creek-cultuur",
    "Syria": "Syrië",
    "Syria (France)": "Syrië (Frans mandaat)",
    "Sámi": "Sami",
    "S’atsoyaha (Yuchi)": "Yuchi",
    "T'atsaot'ine": "Yellowknives (T'atsaot'ine)",
    "Taino": "Taíno",
    "Tajikistan": "Tadzjikistan",
    "Tang Empire": "Tang-dynastie",
    "Tanzania, United Republic of": "Tanzania",
    "Tekohá (Guarani)": "Guaraní",
    "Tekohá (Ñandeva - Avá Guaraní)": "Avá-Guaraní",
    "Teton": "Teton (Lakota)",
    "Teutonic Knights": "Duitse Orde",
    "Thai": "Thai",
    "Thai Kingdoms": "Thaise koninkrijken",
    "Thailand": "Thailand",
    "Thrace": "Thracië",
    "Thule": "Thulecultuur",
    "Tiahuanaco Empire": "Tiwanaku-rijk",
    "Tibet": "Tibet",
    "Tibetan Empire": "Tibetaanse Rijk",
    "Tibetans": "Tibetanen",
    "Tibeto-Burmanese": "Tibeto-Birmaanse volken",
    "Timurid Emirates": "Timoeridische emiraten",
    "Timurid Empire": "Timoeridenrijk",
    "Toba Wei": "Noordelijke Wei (Tuoba)",
    "Tokugawa shogunate": "Tokugawa-shogunaat",
    "Touareg": "Toeareg",
    "Transvaal": "Transvaal",
    "Tripolitana (UK Lybia)": "Tripolitanië (Brits bestuur)",
    "Tsardom of Muscovy": "Tsaardom Moskovië",
    "Tsuu T'ina": "Tsuu T'ina (Sarcee)",
    "Tuareg Nomadic Tribes": "Toearegstammen",
    "Tuaregs": "Toeareg",
    "Tufan Empire": "Tibetaanse Rijk (Tufan)",
    "Tukular Caliphate": "Toucouleur-rijk",
    "Tungus": "Toengoezen",
    "Tungusic Tribes": "Toengoezische stammen",
    "Tunisia": "Tunesië",
    "Tupis": "Tupi",
    "Turan": "Toeran",
    "Turcik tribes": "Turkse stammen",
    "Turkey": "Turkije",
    "Turkmenistan": "Turkmenistan",
    "Tłı̨chǫ Ndè": "Tłı̨chǫ (Dogrib)",
    "USSR": "Sovjet-Unie",
    "Uganda": "Oeganda",
    "Ukraine": "Oekraïne",
    "Umayyad Caliphate": "Kalifaat van de Omajjaden",
    "Union of South Africa": "Unie van Zuid-Afrika",
    "United Kingdom": "Verenigd Koninkrijk",
    "United Kingdom of Great Britain and Ireland": "Verenigd Koninkrijk van Groot-Brittannië en Ierland",
    "United Provinces of the Río de la Plata": "Verenigde Provinciën van de Río de la Plata",
    "United States": "Verenigde Staten",
    "United States of America": "Verenigde Staten",
    "Ur": "Ur",
    "Urartu": "Urartu",
    "Urnfield cultures": "Urnenveldenculturen",
    "Uruguay": "Uruguay",
    "Ute": "Ute",
    "Uyghurs": "Oeigoeren",
    "Uzbekistan": "Oezbekistan",
    "Vakataka": "Vakataka-rijk",
    "Vandals": "Vandalen",
    "Vazimba": "Vazimba",
    "Vedic Aryans": "Vedische Ariërs",
    "Venezuela": "Venezuela",
    "Veps": "Wepsen",
    "Viceroyalty of Brazil": "Onderkoninkrijk Brazilië",
    "Viceroyalty of New Granada": "Onderkoninkrijk Nieuw-Granada",
    "Viceroyalty of New Spain": "Onderkoninkrijk Nieuw-Spanje",
    "Viceroyalty of Peru": "Onderkoninkrijk Peru",
    "Viceroyalty of the Río de la Plata": "Onderkoninkrijk Río de la Plata",
    "Victoria (UK)": "Victoria (Brits)",
    "Vietnam": "Vietnam",
    "Vijayanagara": "Vijayanagara-rijk",
    "Visigothic Kingdom": "Visigotische Rijk",
    "Visigoths": "Visigoten",
    "Volga Bulgars": "Wolga-Bulgaren",
    "Vuntut Gwitchin": "Vuntut Gwitchin",
    "Wabanaki (Dawnland Confederacy)": "Wabanaki-confederatie",
    "Wadai Empire": "Wadai-rijk",
    "Wallmapu (Mapuche)": "Mapuche",
    "Wari": "Wari",
    "Watassid Morocco": "Marokko (Wattasiden)",
    "West African cereal farmers": "West-Afrikaanse graanboeren",
    "West Francia": "West-Frankische Rijk",
    "West Germany": "West-Duitsland",
    "Western Australia (UK)": "West-Australië (Brits)",
    "Western Chalukyas": "Westelijke Chalukya's",
    "Western Gokturk Khaganate": "Westelijke Göktürkse kanaat",
    "Western Roman Empire": "West-Romeinse Rijk",
    "Western Sahara": "Westelijke Sahara",
    "White Horde": "Witte Horde",
    "White Russia": "Wit-Rusland",
    "Wichita": "Wichita",
    "Wiradjuri": "Wiradjuri",
    "Wu": "Wu",
    "Xia": "Xia",
    "Xinjiang": "Xinjiang",
    "Xiongnu": "Xiongnu",
    "Xixia": "Westelijke Xia",
    "Yamato": "Yamato",
    "Yamnaya culture": "Jamnacultuur",
    "Yanktonai": "Yanktonai (Dakota)",
    "Yanomami": "Yanomami",
    "Yayoi": "Yayoicultuur",
    "Yeke": "Yeke",
    "Yemen": "Jemen",
    "Yemen (UK)": "Jemen (Brits)",
    "Yuezhi": "Yuezhi",
    "Yugoslavia": "Joegoslavië",
    "Yukagir": "Joekagieren",
    "Yup'ik & Cup'ik": "Yupik",
    "Yup’ik/Cup’ik": "Yupik",
    "Zaire": "Zaïre",
    "Zaire (Belgium)": "Belgisch-Congo",
    "Zambia": "Zambia",
    "Zanzibar": "Zanzibar",
    "Zayyanid Caliphate": "Rijk van de Zajjaniden",
    "Zhangzhung Kingdom": "Koninkrijk Zhangzhung",
    "Zhou states": "Zhou-staten",
    "Zimbabwe": "Zimbabwe",
    "[Gáuigú (Kiowa)": "Kiowa",
    "central Asian khanates": "Centraal-Aziatische kanaten",
    "city-states": "Stadstaten",
    "minor Hindu and Buddhist kingdoms": "Kleine hindoeïstische en boeddhistische koninkrijken",
    "minor Hindu and Buddhist states": "Kleine hindoeïstische en boeddhistische staten",
    "minor Hindu kingdoms": "Kleine hindoekoninkrijken",
    "minor states": "Kleine staten",
    "minor states under Indian influence": "Kleine staten onder Indiase invloed",
    "state societies and Aramaean kingdoms": "Staten en Aramese koninkrijken",
    "Đại Việt": "Dai Viet",
    "ᏣᎳᎫᏪᏘᏱ Tsalaguwetiyi (Cherokee, East)": "Cherokee (oostelijk)",
    "ᒋᑦ ᐊᔅᒋᓄᐤ St'aschinuw (Naskapi)": "Naskapi",
    "𐓏𐒰𐓓𐒰𐓓𐒷 𐒼𐓂𐓊𐒻 𐓆𐒻𐒿𐒷 𐓀𐒰^𐓓𐒰^(Osage)": "Osage",
    "Akaitcho": "Akaitcho (Dene)",
    "Anishinabewaki ᐊᓂᔑᓈᐯᐗᑭ": "Anishinaabe",
    "Beaver": "Beaver (Dane-zaa)",
    "Gwich'in Nành": "Gwich'in",
    "Na-cho Nyak Dun": "Na-Cho Nyäk Dun",
    "Shita Got’ine": "Shita Got'ine (Dene)",
    "Chichas": "Chichas",
}


def jaar_van(bestand):
    m = re.match(r"world_(bc)?(\d+)\.geojson$", os.path.basename(bestand))
    if not m:
        return None
    return -int(m.group(2)) if m.group(1) else int(m.group(2))


def opp(ring):
    """Oppervlakte met teken (vierkante graden) van een ring [[lon, lat], ...]."""
    s = 0.0
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i][0], ring[i][1]
        x2, y2 = ring[(i + 1) % n][0], ring[(i + 1) % n][1]
        s += x1 * y2 - x2 * y1
    return s / 2


def zwaartepunt(ring):
    a = cx = cy = 0.0
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i][0], ring[i][1]
        x2, y2 = ring[(i + 1) % n][0], ring[(i + 1) % n][1]
        k = x1 * y2 - x2 * y1
        a += k
        cx += (x1 + x2) * k
        cy += (y1 + y2) * k
    if abs(a) < 1e-12:
        return (sum(p[0] for p in ring) / n, sum(p[1] for p in ring) / n)
    return (cx / (3 * a), cy / (3 * a))


def sneden(ring, lat):
    """Lengtegraden waar de horizontale lijn op 'lat' de ring snijdt, gesorteerd."""
    xs = []
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i][0], ring[i][1]
        x2, y2 = ring[(i + 1) % n][0], ring[(i + 1) % n][1]
        if (y1 > lat) != (y2 > lat):
            xs.append(x1 + (lat - y1) * (x2 - x1) / (y2 - y1))
    xs.sort()
    return xs


def binnen(ring, x, y):
    return sum(1 for s in sneden(ring, y) if s < x) % 2 == 1


def labelpunt(ring):
    """Zwaartepunt; valt dat buiten de ring, dan het midden van het breedste stuk op een
    horizontale lijn (geprobeerd op de breedte van het zwaartepunt en op enkele andere)."""
    cx, cy = zwaartepunt(ring)
    if binnen(ring, cx, cy):
        return cx, cy
    ys = [p[1] for p in ring]
    lo, hi = min(ys), max(ys)
    beste = None
    for lat in [cy] + [lo + (hi - lo) * f for f in (0.5, 0.35, 0.65, 0.2, 0.8)]:
        xs = sneden(ring, lat)
        for i in range(0, len(xs) - 1, 2):
            b = xs[i + 1] - xs[i]
            if beste is None or b > beste[0]:
                beste = (b, (xs[i] + xs[i + 1]) / 2, lat)
        if beste and lat == cy and beste[0] > 1.0:
            break
    return (beste[1], beste[2]) if beste else (cx, cy)


def dp(pts, tol):
    """Douglas-Peucker op een open lijn, zonder recursie."""
    n = len(pts)
    if n < 3:
        return list(pts)
    houd = [False] * n
    houd[0] = houd[-1] = True
    stapel = [(0, n - 1)]
    t2 = tol * tol
    while stapel:
        a, b = stapel.pop()
        if b - a < 2:
            continue
        ax, ay = pts[a][0], pts[a][1]
        dx, dy = pts[b][0] - ax, pts[b][1] - ay
        l2 = dx * dx + dy * dy
        dmax, imax = -1.0, -1
        for i in range(a + 1, b):
            px, py = pts[i][0] - ax, pts[i][1] - ay
            if l2 == 0:
                d = px * px + py * py
            else:
                t = (px * dx + py * dy) / l2
                t = 0.0 if t < 0 else (1.0 if t > 1 else t)
                ex, ey = px - t * dx, py - t * dy
                d = ex * ex + ey * ey
            if d > dmax:
                dmax, imax = d, i
        if dmax > t2:
            houd[imax] = True
            stapel.append((a, imax))
            stapel.append((imax, b))
    return [p for p, h in zip(pts, houd) if h]


def vereenvoudig(ring):
    """Gesloten ring -> platte, afgeronde, gesloten lijst, of None als er niets overblijft."""
    if len(ring) > 1 and ring[0][0] == ring[-1][0] and ring[0][1] == ring[-1][1]:
        ring = ring[:-1]
    if len(ring) < 3:
        return None
    x0, y0 = ring[0][0], ring[0][1]
    ver = max(range(len(ring)), key=lambda i: (ring[i][0] - x0) ** 2 + (ring[i][1] - y0) ** 2)
    pts = dp(ring[:ver + 1], TOLERANTIE)[:-1] + dp(ring[ver:] + [ring[0]], TOLERANTIE)[:-1]
    uit = []
    for p in pts:
        q = (round(max(-180.0, min(180.0, p[0])), 1), round(max(-90.0, min(90.0, p[1])), 1))
        if not uit or uit[-1] != q:
            uit.append(q)
    while len(uit) > 1 and uit[0] == uit[-1]:
        uit.pop()
    if len(uit) < 3 or abs(opp(uit)) < 0.05:
        return None
    uit.append(uit[0])
    plat = []
    for x, y in uit:
        plat.append(int(x) if x == int(x) else x)
        plat.append(int(y) if y == int(y) else y)
    return plat


def tekst(v):
    return " ".join(str(v).split()) if v is not None else ""


def zet_om(pad):
    """Eén GeoJSON-bestand -> lijst van staten. Geeft ook tellingen terug."""
    with open(pad, encoding="utf-8") as f:
        gj = json.load(f)
    staten = {}
    tel = {"features": 0, "naamloos": 0, "klein": 0, "sprong": 0, "precisie": {}}
    for ft in gj["features"]:
        tel["features"] += 1
        pr = ft.get("properties") or {}
        naam = tekst(pr.get("NAME"))
        geo = ft.get("geometry")
        bp = pr.get("BORDERPRECISION")
        if not naam:
            tel["naamloos"] += 1
            continue
        if naam in WEG:
            continue
        tel["precisie"][bp] = tel["precisie"].get(bp, 0) + 1
        if not geo or not geo.get("coordinates"):
            continue
        polys = geo["coordinates"] if geo["type"] == "MultiPolygon" else [geo["coordinates"]]
        onder = tekst(pr.get("SUBJECTO"))
        sleutel = (naam, onder if onder and onder != naam else "")
        st = staten.setdefault(sleutel, {"delen": []})
        for poly in polys:
            if not poly or len(poly[0]) < 4:
                continue
            buiten = poly[0]
            a = abs(opp(buiten))
            if a < MIN_OPP:
                tel["klein"] += 1
                continue
            if any(abs(buiten[i][0] - buiten[i - 1][0]) > 180 for i in range(1, len(buiten))):
                tel["sprong"] += 1      # zou een lijn dwars over de kaart geven
                continue
            netto = a - sum(abs(opp(g)) for g in poly[1:])
            plat = vereenvoudig(buiten)
            if plat is None:
                tel["klein"] += 1
                continue
            st["delen"].append((a, netto, buiten, plat))
    uit = []
    for (naam, onder), st in staten.items():
        if not st["delen"]:
            continue
        st["delen"].sort(key=lambda d: -d[0])
        gr = st["delen"][0][3]      # labelpunt op de vereenvoudigde ring, zoals die getekend wordt
        cx, cy = labelpunt([(gr[i], gr[i + 1]) for i in range(0, len(gr) - 2, 2)])
        rec = {"n": naam}
        if onder:
            rec["o"] = onder
        rec["c"] = [round(cx, 1), round(cy, 1)]
        rec["a"] = round(sum(d[1] for d in st["delen"]), 1)
        rec["p"] = [d[3] for d in st["delen"]]
        uit.append(rec)
    uit.sort(key=lambda r: -r["a"])
    return uit, tel


def controlekaart(staten, pad):
    from PIL import Image, ImageDraw
    import colorsys
    import zlib
    b, h = 1440, 720
    im = Image.new("RGB", (b, h), (14, 20, 32))
    d = ImageDraw.Draw(im)
    for st in staten:
        k = zlib.crc32((st.get("o") or st["n"]).encode("utf-8"))
        r, g, bl = colorsys.hsv_to_rgb((k % 360) / 360, 0.45 + (k >> 9) % 40 / 100, 0.6 + (k >> 17) % 35 / 100)
        kleur = (int(r * 255), int(g * 255), int(bl * 255))
        for p in st["p"]:
            xy = [((p[i] + 180) * b / 360, (90 - p[i + 1]) * h / 180) for i in range(0, len(p), 2)]
            d.polygon(xy, fill=kleur, outline=(10, 10, 10))
    for st in staten:
        x, y = (st["c"][0] + 180) * b / 360, (90 - st["c"][1]) * h / 180
        d.ellipse([x - 1.5, y - 1.5, x + 1.5, y + 1.5], fill=(255, 255, 255))
        if st["a"] >= NAAM_OPP:
            d.text((x + 3, y - 5), NAMEN.get(st["n"], st["n"])[:22], fill=(255, 255, 255))
    im.save(pad)


def main():
    os.makedirs(UIT, exist_ok=True)
    bestanden = []
    for pad in glob.glob(os.path.join(DATA, "bron", "world_*.geojson")):
        j = jaar_van(pad)
        if j is not None and j >= VROEGST:
            bestanden.append((j, pad))
    bestanden.sort()
    if not bestanden:
        sys.exit("geen bronbestanden in " + os.path.join(DATA, "bron"))
    for oud in glob.glob(os.path.join(UIT, "*.json")):
        os.remove(oud)
    stappen, groot, totaal = [], {}, 0
    for j, pad in bestanden:
        staten, tel = zet_om(pad)
        naam = "%d.json" % j
        doel = os.path.join(UIT, naam)
        with open(doel, "w", encoding="utf-8") as f:
            json.dump(staten, f, ensure_ascii=False, separators=(",", ":"))
        kb = os.path.getsize(doel) / 1024
        totaal += kb
        stappen.append({"jaar": j, "bestand": naam})
        for st in staten:
            if st["a"] >= NAAM_OPP:
                groot[st["n"]] = max(groot.get(st["n"], 0), st["a"])
        print("%6d  %4d staten  %6.0f kB  features %4d  naamloos %4d  klein %4d  sprong %d  precisie %s" % (
            j, len(staten), kb, tel["features"], tel["naamloos"], tel["klein"], tel["sprong"],
            dict(sorted(tel["precisie"].items(), key=lambda t: str(t[0])))))
        if KAARTEN and j in (-500, 100, 1492, 1900):
            controlekaart(staten, os.path.join(DATA, "controle_%d.png" % j))
    namen = {k: NAMEN[k] for k in sorted(groot) if k in NAMEN}
    onvertaald = sorted(k for k in groot if k not in NAMEN)
    index = {
        "id": "rijken",
        "soort": "vlakken",
        "titel": "Rijken en staten",
        "toelichting": ("Rijken, staten en cultuurgebieden op %d momenten tussen 3000 v.Chr. en 2010. "
                        "De grenzen zijn grof en vóór ongeveer 1650 slechts een benadering: oude rijken hadden "
                        "geen scherpe grenzen en overlapten elkaar; de bron noemt zichzelf werk in uitvoering."
                        % len(stappen)),
        "bron": ("André Ourednik e.a., historical-basemaps (Historical boundaries of world countries and "
                 "cultural regions), licentie GPL-3.0, https://github.com/aourednik/historical-basemaps"),
        "namen": namen,
        "stappen": stappen,
    }
    with open(os.path.join(UIT, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, indent=1)
    print("stappen %d, totaal %.0f kB, namen >= %g: %d, vertaald %d" % (
        len(stappen), totaal, NAAM_OPP, len(groot), len(namen)))
    with open(os.path.join(DATA, "onvertaald.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(onvertaald) + "\n")
    with open(os.path.join(DATA, "groot.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(sorted(groot)) + "\n")


if __name__ == "__main__":
    main()
