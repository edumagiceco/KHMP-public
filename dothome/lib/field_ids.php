<?php
// SHA-256 digest => participant ID. Never deploy shared credentials.
$file=__DIR__.'/field_ids.local.php';
return is_file($file) ? require $file : [];
