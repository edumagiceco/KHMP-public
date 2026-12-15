<?php
// Disabled until a private, untracked file contains a newly generated digest.
$file=__DIR__.'/cost-access.local.php';
return is_file($file) ? require $file : '';
